#!/usr/bin/env bash
# Normalize ATRIUM_SSH_KNOWN_HOSTS onto ATRIUM_SSH_HOST[:PORT] for StrictHostKeyChecking.
# Usage:
#   bash .github/scripts/lib/write-ssh-known-hosts.sh /path/to/known_hosts
#
# Env:
#   ATRIUM_SSH_KNOWN_HOSTS (required)
#   ATRIUM_SSH_HOST (required)
#   ATRIUM_SSH_PORT (default 22)
set -euo pipefail

OUT="${1:-}"
[[ -n "${OUT}" ]] || { echo "usage: write-ssh-known-hosts.sh <outfile>" >&2; exit 1; }

HOST="${ATRIUM_SSH_HOST:-}"
PORT="${ATRIUM_SSH_PORT:-22}"
RAW="${ATRIUM_SSH_KNOWN_HOSTS:-}"

[[ -n "${HOST}" ]] || { echo "Missing ATRIUM_SSH_HOST" >&2; exit 1; }
[[ -n "${RAW}" ]] || { echo "Missing ATRIUM_SSH_KNOWN_HOSTS" >&2; exit 1; }
[[ "${PORT}" =~ ^[0-9]+$ ]] || { echo "Invalid ATRIUM_SSH_PORT" >&2; exit 1; }

# Strip CR; unwrap a single surrounding quote pair people paste by accident.
RAW="${RAW//$'\r'/}"
if [[ "${RAW}" == \"*\" && "${RAW}" == *\" ]]; then
  RAW="${RAW:1:${#RAW}-2}"
elif [[ "${RAW}" == \'*\' && "${RAW}" == *\' ]]; then
  RAW="${RAW:1:${#RAW}-2}"
fi

MARKER="${HOST}"
if [[ "${PORT}" != "22" ]]; then
  MARKER="[${HOST}]:${PORT}"
fi

export WRITE_KH_RAW="${RAW}"
export WRITE_KH_MARKER="${MARKER}"
export WRITE_KH_OUT="${OUT}"

node <<'NODE'
const fs = require('fs');
const raw = String(process.env.WRITE_KH_RAW || '');
const marker = String(process.env.WRITE_KH_MARKER || '');
const out = String(process.env.WRITE_KH_OUT || '');

const keyTypes = new Set([
  'ssh-ed25519',
  'ssh-rsa',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
  'ssh-dss',
  'rsa-sha2-256',
  'rsa-sha2-512',
]);

const preference = [
  'ssh-ed25519',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
  'rsa-sha2-512',
  'rsa-sha2-256',
  'ssh-rsa',
];

const byType = new Map();
let remapped = 0;

for (const line of raw.split(/\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;

  const parts = trimmed.split(/\s+/);
  if (parts.length < 3) continue;

  let idx = 0;
  let prefix = '';
  if (parts[0] === '@cert-authority' || parts[0] === '@revoked') {
    prefix = `${parts[0]} `;
    idx = 1;
  }
  if (parts.length - idx < 3) continue;

  const type = parts[idx + 1];
  const key = parts[idx + 2];
  if (!keyTypes.has(type)) continue;
  if (!key || key.length < 16) continue;

  // Drop original host / |1|hash marker; bind key material to ATRIUM_SSH_HOST.
  const originalHost = parts[idx];
  if (originalHost !== marker) remapped += 1;
  // Keep first occurrence per type (secret may contain mixed stale lines).
  if (!byType.has(type)) {
    byType.set(type, `${prefix}${marker} ${type} ${key}`);
  }
}

if (!byType.size) {
  console.error('ATRIUM_SSH_KNOWN_HOSTS has no usable host-key lines');
  process.exit(1);
}

// One algorithm only: stale ECDSA + current RSA/ed25519 in the same file
// causes "REMOTE HOST IDENTIFICATION HAS CHANGED" even when another type matches.
let chosenType = preference.find((t) => byType.has(t));
if (!chosenType) chosenType = [...byType.keys()][0];
const lines = [byType.get(chosenType)];

fs.writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(
  `known_hosts_lines=1 remapped=${remapped} marker=${marker} types=${chosenType} skipped_types=${[...byType.keys()].filter((t) => t !== chosenType).join(',') || 'none'}`
);
NODE

chmod 600 "${OUT}"
