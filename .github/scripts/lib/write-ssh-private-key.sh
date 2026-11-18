#!/usr/bin/env bash
# Normalize ATRIUM_SSH_PRIVATE_KEY into an OpenSSH-readable key file.
# Usage:
#   bash .github/scripts/lib/write-ssh-private-key.sh /path/to/keyfile
#
# Env:
#   ATRIUM_SSH_PRIVATE_KEY (required)
set -euo pipefail

OUT="${1:-}"
[[ -n "${OUT}" ]] || { echo "usage: write-ssh-private-key.sh <outfile>" >&2; exit 1; }

RAW="${ATRIUM_SSH_PRIVATE_KEY:-}"
[[ -n "${RAW}" ]] || { echo "Missing ATRIUM_SSH_PRIVATE_KEY" >&2; exit 1; }

export WRITE_KEY_RAW="${RAW}"
export WRITE_KEY_OUT="${OUT}"

node <<'NODE'
const fs = require('fs');
let raw = String(process.env.WRITE_KEY_RAW || '');
const out = String(process.env.WRITE_KEY_OUT || '');

// Common secret paste issues
raw = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
if (
  (raw.startsWith('"') && raw.endsWith('"')) ||
  (raw.startsWith("'") && raw.endsWith("'"))
) {
  raw = raw.slice(1, -1);
}
// Literal backslash-n (single-line secret) → real newlines
if (!raw.includes('\n') && raw.includes('\\n')) {
  raw = raw.split('\\n').join('\n');
}
raw = raw.trim() + '\n';

const hasOpenSsh = raw.includes('BEGIN OPENSSH PRIVATE KEY');
const hasRsa = raw.includes('BEGIN RSA PRIVATE KEY');
const hasEc = raw.includes('BEGIN EC PRIVATE KEY');
const hasGeneric = raw.includes('BEGIN PRIVATE KEY');
if (!hasOpenSsh && !hasRsa && !hasEc && !hasGeneric) {
  console.error(
    'ATRIUM_SSH_PRIVATE_KEY missing BEGIN … PRIVATE KEY header — paste full file including BEGIN/END lines'
  );
  process.exit(1);
}
if (!raw.includes('END ') || !raw.includes('PRIVATE KEY-----')) {
  console.error('ATRIUM_SSH_PRIVATE_KEY missing END … PRIVATE KEY footer');
  process.exit(1);
}

fs.writeFileSync(out, raw, { encoding: 'utf8', mode: 0o600 });

let kind = 'unknown';
if (hasOpenSsh) kind = 'openssh';
else if (hasRsa) kind = 'rsa-pem';
else if (hasEc) kind = 'ec-pem';
else if (hasGeneric) kind = 'pkcs8';
const lines = raw.split('\n').filter((l) => l.length > 0).length;
console.log(`private_key_lines=${lines} format=${kind}`);
NODE

chmod 600 "${OUT}"

# Fail fast with a clear message (do not print key material).
if ! ssh-keygen -y -f "${OUT}" >/dev/null 2>&1; then
  echo "::error::ATRIUM_SSH_PRIVATE_KEY is not readable by OpenSSH (libcrypto)." >&2
  echo "Re-create and set the secret from the private key file (full PEM, real newlines):" >&2
  echo "  ssh-keygen -t ed25519 -f atrium-cd-deploy -N \"\"" >&2
  echo "  gh secret set ATRIUM_SSH_PRIVATE_KEY --env production < atrium-cd-deploy" >&2
  echo "Put the matching .pub line into the server authorized_keys." >&2
  exit 1
fi

echo "private_key_ok=true"
