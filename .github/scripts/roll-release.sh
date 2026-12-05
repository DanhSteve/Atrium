#!/usr/bin/env bash
# Roll Swarm services to digests in release-manifest.json (promote-only).
# Does NOT docker build / stack deploy full file.
#
# Usage:
#   bash .github/scripts/roll-release.sh [--dry-run] [--prev path] <release-manifest.json>
#
# Env:
#   ATRIUM_STACK_PREFIX  default atrium_ (unused beyond listing filter)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

DRY_RUN="false"
PREV=""
MANIFEST=""

usage() {
  sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN="true"; shift ;;
    --prev) PREV="${2:-}"; shift 2 ;;
    -h|--help) usage 0 ;;
    -*)
      echo "Unknown arg: $1" >&2
      usage 1
      ;;
    *)
      MANIFEST="$1"
      shift
      ;;
  esac
done

[[ -n "${MANIFEST}" ]] || { echo "release-manifest.json path required" >&2; usage 1; }
if [[ ! -f "${MANIFEST}" ]]; then
  if [[ -f "${ROOT}/${MANIFEST}" ]]; then
    MANIFEST="${ROOT}/${MANIFEST}"
  else
    echo "Manifest not found: ${MANIFEST}" >&2
    exit 1
  fi
fi

HAS_DOCKER="false"
if command -v docker >/dev/null 2>&1; then
  HAS_DOCKER="true"
fi

EXISTING_CSV=""
if [[ "${HAS_DOCKER}" == "true" ]]; then
  mapfile -t EXISTING < <(docker service ls --format '{{.Name}}' 2>/dev/null | grep -E '^atrium_' || true)
  if [[ ${#EXISTING[@]} -gt 0 ]]; then
    EXISTING_CSV="$(IFS=,; echo "${EXISTING[*]}")"
  fi
elif [[ "${DRY_RUN}" != "true" ]]; then
  echo "docker not found on PATH" >&2
  exit 1
fi

PLAN_ARGS=(--next "${MANIFEST}" --json)
[[ -n "${PREV}" ]] && PLAN_ARGS+=(--prev "${PREV}")
[[ -n "${EXISTING_CSV}" ]] && PLAN_ARGS+=(--existing "${EXISTING_CSV}")

PLAN_JSON="$(node "${ROOT}/.github/scripts/roll-release.mjs" "${PLAN_ARGS[@]}")"
UPDATE_COUNT="$(node -e 'const p=JSON.parse(process.argv[1]); process.stdout.write(String((p.updates||[]).length))' "${PLAN_JSON}")"

if [[ "${UPDATE_COUNT}" == "0" ]]; then
  echo "No services to roll (digests unchanged)."
  exit 0
fi

echo "=== Roll plan (${UPDATE_COUNT} service(s)) ==="
node -e '
const p = JSON.parse(process.argv[1]);
for (const u of p.updates) {
  const short = String(u.digest).split("@").pop() || u.digest;
  console.log(`${u.fullName} order=${u.order} digest=${short}`);
}
' "${PLAN_JSON}"

# Apply or dry-run: skip services whose live Swarm image digest already matches.
node -e '
const { spawnSync } = require("child_process");
const p = JSON.parse(process.argv[1]);
const dryRun = process.argv[2] === "true";
const hasDocker = process.argv[3] === "true";

function digestKey(d) {
  const s = String(d || "").trim();
  const at = s.lastIndexOf("@");
  if (at >= 0) return s.slice(at + 1);
  return s;
}
function digestsEqual(a, b) {
  const ka = digestKey(a);
  const kb = digestKey(b);
  return Boolean(ka && kb && ka === kb);
}
function liveImage(fullName) {
  if (!hasDocker) return "";
  const r = spawnSync(
    "docker",
    ["service", "inspect", fullName, "--format", "{{.Spec.TaskTemplate.ContainerSpec.Image}}"],
    { encoding: "utf8" }
  );
  if (r.status !== 0) return "";
  return String(r.stdout || "").trim();
}

let failed = 0;
let updated = 0;
let skipped = 0;

for (const u of p.updates) {
  const current = liveImage(u.fullName);
  if (current && digestsEqual(current, u.digest)) {
    console.log(`skip ${u.fullName} (digest already live)`);
    skipped += 1;
    continue;
  }

  const args = [
    "service", "update",
    "--image", u.digest,
    "--update-parallelism", "1",
    "--update-failure-action", "rollback",
    "--update-order", u.order,
    "--with-registry-auth",
    u.fullName,
  ];

  if (dryRun) {
    console.log("+ docker", args.join(" "));
    updated += 1;
    continue;
  }

  console.log("+ docker", args.join(" "));
  const r = spawnSync("docker", args, { stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`FAILED ${u.fullName} exit=${r.status}`);
    failed += 1;
  } else {
    updated += 1;
  }
}

console.log(`roll_summary updated=${updated} skipped=${skipped} failed=${failed}`);
if (!dryRun && updated === 0 && failed === 0) {
  console.log("No services to roll (live digests already match).");
}
process.exit(failed > 0 ? 1 : 0);
' "${PLAN_JSON}" "${DRY_RUN}" "${HAS_DOCKER}"
