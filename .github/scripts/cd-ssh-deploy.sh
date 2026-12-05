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

KEY_FILE="${TMPDIR_SSH}/id_deploy"
KNOWN_FILE="${TMPDIR_SSH}/known_hosts"
# Normalize private key (CRLF / literal \n / quotes) then validate with ssh-keygen.
bash "${ROOT}/.github/scripts/lib/write-ssh-private-key.sh" "${KEY_FILE}"
# Rebind known_hosts key material to ATRIUM_SSH_HOST (fixes IP vs DNS / |1|hash mismatch).
bash "${ROOT}/.github/scripts/lib/write-ssh-known-hosts.sh" "${KNOWN_FILE}"

SSH_OPTS=(
  -i "${KEY_FILE}"
  -o "UserKnownHostsFile=${KNOWN_FILE}"
  -o "GlobalKnownHostsFile=/dev/null"
  -o "StrictHostKeyChecking=yes"
  -o "IdentitiesOnly=yes"
  -o "BatchMode=yes"
  -o "PreferredAuthentications=publickey"
  -o "PasswordAuthentication=no"
  -o "Port=${PORT}"
  -o "HostKeyAlgorithms=ssh-ed25519,ecdsa-sha2-nistp256,rsa-sha2-512,rsa-sha2-256,ssh-rsa"
)

echo "Preparing remote directories..."
SSH_ERR="${TMPDIR_SSH}/ssh.err"
if ! ssh "${SSH_OPTS[@]}" "${USER_NAME}@${HOST}" \
  "mkdir -p '${REMOTE_DIR}' '${REMOTE_SCRIPTS}'" 2>"${SSH_ERR}"; then
  cat "${SSH_ERR}" >&2 || true
  if grep -qiE 'REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed|No .+ host key is known' "${SSH_ERR}"; then
    echo "::error::SSH host key check failed. Re-set ATRIUM_SSH_KNOWN_HOSTS with:" >&2
    echo "  ssh-keyscan -p ${PORT} -T 5 ${HOST}" >&2
  elif grep -qiE 'Permission denied|error in libcrypto|Load key' "${SSH_ERR}"; then
    echo "::error::SSH auth failed. Re-set ATRIUM_SSH_PRIVATE_KEY (full PEM) and ensure .pub is in server authorized_keys for ${USER_NAME}." >&2
  else
    echo "::error::SSH failed before deploy (see log above)." >&2
  fi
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
