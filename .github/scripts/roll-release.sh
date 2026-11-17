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

EXISTING_CSV=""
if [[ "${DRY_RUN}" != "true" ]]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "docker not found on PATH" >&2
    exit 1
  fi
  mapfile -t EXISTING < <(docker service ls --format '{{.Name}}' 2>/dev/null | grep -E '^atrium_' || true)
  if [[ ${#EXISTING[@]} -gt 0 ]]; then
    EXISTING_CSV="$(IFS=,; echo "${EXISTING[*]}")"
  fi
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

if [[ "${DRY_RUN}" == "true" ]]; then
  echo "=== dry-run: docker commands ==="
  node "${ROOT}/.github/scripts/roll-release.mjs" --next "${MANIFEST}" ${PREV:+--prev "${PREV}"} ${EXISTING_CSV:+--existing "${EXISTING_CSV}"}
  exit 0
fi

node -e '
const { spawnSync } = require("child_process");
const p = JSON.parse(process.argv[1]);
let failed = 0;
for (const u of p.updates) {
  const args = [
    "service", "update",
    "--image", u.digest,
    "--update-parallelism", "1",
    "--update-failure-action", "rollback",
    "--update-order", u.order,
    "--with-registry-auth",
    u.fullName,
  ];
  console.log("+ docker", args.join(" "));
  const r = spawnSync("docker", args, { stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`FAILED ${u.fullName} exit=${r.status}`);
    failed += 1;
  }
}
process.exit(failed > 0 ? 1 : 0);
' "${PLAN_JSON}"
