#!/usr/bin/env bash
# Dry-run / validation tests for cd-ssh-deploy.sh (no network).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="${ROOT}/.github/scripts/cd-ssh-deploy.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

pass=0
fail=0

assert_ok() {
  local name="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "PASS ${name}"
    pass=$((pass + 1))
  else
    echo "FAIL ${name}"
    fail=$((fail + 1))
  fi
}

assert_fail() {
  local name="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "FAIL ${name} (expected non-zero)"
    fail=$((fail + 1))
  else
    echo "PASS ${name}"
    pass=$((pass + 1))
  fi
}

assert_contains() {
  local name="$1"
  local needle="$2"
  local haystack="$3"
  if [[ "${haystack}" == *"${needle}"* ]]; then
    echo "PASS ${name}"
    pass=$((pass + 1))
  else
    echo "FAIL ${name} (missing: ${needle})"
    fail=$((fail + 1))
  fi
}

assert_not_contains() {
  local name="$1"
  local needle="$2"
  local haystack="$3"
  if [[ "${haystack}" == *"${needle}"* ]]; then
    echo "FAIL ${name} (unexpected: ${needle})"
    fail=$((fail + 1))
  else
    echo "PASS ${name}"
    pass=$((pass + 1))
  fi
}

# Minimal manifests for dry-run path (files must exist).
cat > "${TMP}/next.json" <<'EOF'
{"releaseId":"R20260101-2","commit":"bbb","services":{"auth-service":{"digest":"ghcr.io/o/atrium/auth-service@sha256:bb"}}}
EOF
cat > "${TMP}/prev.json" <<'EOF'
{"releaseId":"R20260101-1","commit":"aaa","services":{"auth-service":{"digest":"ghcr.io/o/atrium/auth-service@sha256:aa"}}}
EOF

export ATRIUM_SSH_HOST="prod.example.com"
export ATRIUM_SSH_USER="root"
export ATRIUM_SSH_PORT="22"
export ATRIUM_DEPLOY_PATH="/root/app/Atrium"
# Key/known_hosts unused in dry-run
unset ATRIUM_SSH_PRIVATE_KEY ATRIUM_SSH_KNOWN_HOSTS || true

OUT="$(
  bash "${SCRIPT}" --dry-run --manifest "${TMP}/next.json" --prev "${TMP}/prev.json" 2>&1
)"
assert_contains "dry-run mentions roll-release.sh" "roll-release.sh" "${OUT}"
assert_contains "dry-run mentions --prev" "--prev" "${OUT}"
assert_contains "dry-run mentions ssh target" "ssh root@prod.example.com" "${OUT}"
assert_not_contains "dry-run does not invoke scp binary line as live" $'\nscp ' "${OUT}"

# Bad host (space)
assert_fail "rejects host with space" \
  env ATRIUM_SSH_HOST="bad host" ATRIUM_SSH_USER="root" ATRIUM_SSH_PORT="22" ATRIUM_DEPLOY_PATH="/root/app/Atrium" \
  bash "${SCRIPT}" --dry-run --manifest "${TMP}/next.json" --prev "${TMP}/prev.json"

# Bad path (shell metachar)
assert_fail "rejects path with dollar" \
  env ATRIUM_SSH_HOST="prod.example.com" ATRIUM_SSH_USER="root" ATRIUM_SSH_PORT="22" ATRIUM_DEPLOY_PATH='/tmp/$(rm)' \
  bash "${SCRIPT}" --dry-run --manifest "${TMP}/next.json" --prev "${TMP}/prev.json"

# Missing --prev
assert_fail "requires --prev" \
  env ATRIUM_SSH_HOST="prod.example.com" ATRIUM_SSH_USER="root" \
  bash "${SCRIPT}" --dry-run --manifest "${TMP}/next.json"

# Missing secret key when not dry-run
assert_fail "requires private key when not dry-run" \
  env ATRIUM_SSH_HOST="prod.example.com" ATRIUM_SSH_USER="root" ATRIUM_SSH_PORT="22" ATRIUM_DEPLOY_PATH="/root/app/Atrium" \
  bash "${SCRIPT}" --manifest "${TMP}/next.json" --prev "${TMP}/prev.json"

echo "=== summary pass=${pass} fail=${fail} ==="
[[ "${fail}" -eq 0 ]]
