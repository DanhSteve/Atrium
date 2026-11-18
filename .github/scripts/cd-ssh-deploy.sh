#!/usr/bin/env bash
# SSH promote: copy release manifests + roll-release scripts, then roll only
# services whose digests changed (via roll-release.sh on the remote host).
#
# Usage:
#   bash .github/scripts/cd-ssh-deploy.sh \
#     --manifest ./release-manifest.json \
#     --prev ./prev-release-manifest.json \
#     [--dry-run]
#
# Required env (from GitHub Environment production):
#   ATRIUM_SSH_HOST ATRIUM_SSH_USER ATRIUM_SSH_PRIVATE_KEY ATRIUM_SSH_KNOWN_HOSTS
# Optional:
#   ATRIUM_SSH_PORT (default 22)
#   ATRIUM_DEPLOY_PATH (default /root/app/Atrium)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

DRY_RUN="false"
MANIFEST=""
PREV=""

usage() {
  sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN="true"; shift ;;
    --manifest) MANIFEST="${2:-}"; shift 2 ;;
    --prev) PREV="${2:-}"; shift 2 ;;
    -h|--help) usage 0 ;;
    -*)
      echo "Unknown arg: $1" >&2
      usage 1
      ;;
    *)
      echo "Unexpected arg: $1" >&2
      usage 1
      ;;
  esac
done

SAFE_RE='^[A-Za-z0-9._/-]+$'
HOST_RE='^[A-Za-z0-9._:-]+$'

require_safe() {
  local name="$1"
  local value="$2"
  local re="$3"
  if [[ -z "${value}" ]]; then
    echo "Missing ${name}" >&2
    exit 1
  fi
  if [[ ! "${value}" =~ ${re} ]]; then
    echo "Invalid ${name}: unsafe characters" >&2
    exit 1
  fi
}

resolve_file() {
  local f="$1"
  if [[ -f "${f}" ]]; then
    printf '%s' "${f}"
    return 0
  fi
  if [[ -f "${ROOT}/${f}" ]]; then
    printf '%s' "${ROOT}/${f}"
    return 0
  fi
  return 1
}

[[ -n "${MANIFEST}" ]] || { echo "--manifest required" >&2; exit 1; }
[[ -n "${PREV}" ]] || { echo "--prev required (RULE-04: refuse full-catalog roll)" >&2; exit 1; }

MANIFEST="$(resolve_file "${MANIFEST}")" || { echo "Manifest not found" >&2; exit 1; }
PREV="$(resolve_file "${PREV}")" || { echo "Prev manifest not found" >&2; exit 1; }

HOST="${ATRIUM_SSH_HOST:-}"
USER_NAME="${ATRIUM_SSH_USER:-}"
PORT="${ATRIUM_SSH_PORT:-22}"
DEPLOY_PATH="${ATRIUM_DEPLOY_PATH:-/root/app/Atrium}"
PRIVATE_KEY="${ATRIUM_SSH_PRIVATE_KEY:-}"
KNOWN_HOSTS="${ATRIUM_SSH_KNOWN_HOSTS:-}"

require_safe ATRIUM_SSH_HOST "${HOST}" "${HOST_RE}"
require_safe ATRIUM_SSH_USER "${USER_NAME}" '^[A-Za-z0-9._-]+$'
require_safe ATRIUM_SSH_PORT "${PORT}" '^[0-9]+$'
require_safe ATRIUM_DEPLOY_PATH "${DEPLOY_PATH}" "${SAFE_RE}"

if [[ ! "${PORT}" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "Invalid ATRIUM_SSH_PORT" >&2
  exit 1
fi

ROLL_SH="${ROOT}/.github/scripts/roll-release.sh"
ROLL_MJS="${ROOT}/.github/scripts/roll-release.mjs"
[[ -f "${ROLL_SH}" && -f "${ROLL_MJS}" ]] || {
  echo "roll-release scripts missing under .github/scripts/" >&2
  exit 1
}

REMOTE_DIR="${DEPLOY_PATH}/.release"
REMOTE_SCRIPTS="${DEPLOY_PATH}/.github/scripts"
REMOTE_NEXT="${REMOTE_DIR}/release-manifest.json"
REMOTE_PREV="${REMOTE_DIR}/prev-release-manifest.json"

REMOTE_CMD="set -euo pipefail; cd '${DEPLOY_PATH}'; bash .github/scripts/roll-release.sh --prev '${REMOTE_PREV}' '${REMOTE_NEXT}'"

echo "=== CD SSH deploy ==="
echo "host=${HOST} port=${PORT} user=${USER_NAME} path=${DEPLOY_PATH}"
echo "manifest=$(basename "${MANIFEST}") prev=$(basename "${PREV}")"
echo "remote_cmd=${REMOTE_CMD}"

if [[ "${DRY_RUN}" == "true" ]]; then
  echo "dry-run: would scp roll-release.sh roll-release.mjs + manifests"
  echo "dry-run: would ssh ${USER_NAME}@${HOST} -p ${PORT}"
  echo "dry-run: ${REMOTE_CMD}"
  exit 0
fi

if [[ -z "${PRIVATE_KEY}" ]]; then
  echo "Missing ATRIUM_SSH_PRIVATE_KEY" >&2
  exit 1
fi
if [[ -z "${KNOWN_HOSTS}" ]]; then
  echo "Missing ATRIUM_SSH_KNOWN_HOSTS" >&2
  exit 1
fi

TMPDIR_SSH="$(mktemp -d)"
cleanup() {
  rm -rf "${TMPDIR_SSH}"
}
trap cleanup EXIT

KEY_FILE="${TMPDIR_SSH}/id_ed25519"
KNOWN_FILE="${TMPDIR_SSH}/known_hosts"
# Private key: keep exact PEM body (ensure trailing newline for OpenSSH).
printf '%s\n' "${PRIVATE_KEY}" > "${KEY_FILE}"
chmod 600 "${KEY_FILE}"
# known_hosts: accept one or more lines from ssh-keyscan (rsa/ecdsa/ed25519).
# Hostname in each line MUST match ATRIUM_SSH_HOST exactly (IP vs DNS).
printf '%s\n' "${KNOWN_HOSTS}" > "${KNOWN_FILE}"
chmod 600 "${KNOWN_FILE}"

KH_LINES="$(grep -cE '^\s*[^#[:space:]]' "${KNOWN_FILE}" || true)"
KH_TYPES="$(awk 'NF && $1 !~ /^#/ {print $2}' "${KNOWN_FILE}" | sort -u | tr '\n' ' ')"
echo "known_hosts_lines=${KH_LINES} types=${KH_TYPES}"
if [[ "${KH_LINES}" -lt 1 ]]; then
  echo "ATRIUM_SSH_KNOWN_HOSTS is empty after write — paste full ssh-keyscan output" >&2
  exit 1
fi

SSH_OPTS=(
  -i "${KEY_FILE}"
  -o "UserKnownHostsFile=${KNOWN_FILE}"
  -o "GlobalKnownHostsFile=/dev/null"
  -o "StrictHostKeyChecking=yes"
  -o "IdentitiesOnly=yes"
  -o "BatchMode=yes"
  -o "Port=${PORT}"
  # Prefer ed25519 when present; still allow rsa/ecdsa if secret has those lines.
  -o "HostKeyAlgorithms=ssh-ed25519,ecdsa-sha2-nistp256,rsa-sha2-512,rsa-sha2-256,ssh-rsa"
)

echo "Preparing remote directories..."
if ! ssh "${SSH_OPTS[@]}" "${USER_NAME}@${HOST}" \
  "mkdir -p '${REMOTE_DIR}' '${REMOTE_SCRIPTS}'"; then
  echo "::error::SSH host key check failed. Re-set ATRIUM_SSH_KNOWN_HOSTS with:" >&2
  echo "  ssh-keyscan -p ${PORT} -T 5 ${HOST}" >&2
  echo "Paste ALL non-comment lines; host name/IP must equal ATRIUM_SSH_HOST." >&2
  exit 255
fi

echo "Uploading roll-release scripts..."
scp "${SSH_OPTS[@]}" \
  "${ROLL_SH}" "${ROLL_MJS}" \
  "${USER_NAME}@${HOST}:${REMOTE_SCRIPTS}/"

echo "Uploading manifests..."
scp "${SSH_OPTS[@]}" \
  "${MANIFEST}" "${USER_NAME}@${HOST}:${REMOTE_NEXT}"
scp "${SSH_OPTS[@]}" \
  "${PREV}" "${USER_NAME}@${HOST}:${REMOTE_PREV}"

echo "Running remote roll-release..."
ssh "${SSH_OPTS[@]}" "${USER_NAME}@${HOST}" "${REMOTE_CMD}"

echo "deployed=true path=${DEPLOY_PATH}"
