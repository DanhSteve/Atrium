#!/usr/bin/env node
/**
 * Check env secret sync groups across root + service .env files.
 * Never prints secret values — only status, lengths, and short fingerprints.
 *
 * Usage:
 *   node scripts/check-env-secret-sync.mjs
 *   node scripts/check-env-secret-sync.mjs --vs-history
 *   node scripts/check-env-secret-sync.mjs --require-rotated
 *   node scripts/check-env-secret-sync.mjs --check-docker
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SYNC_GROUPS = {
  JWT_SECRET: [
    '.env',
    'api-gateway/.env',
    'services/auth-service/.env',
    'services/chat-service/.env',
    'services/role-permission-service/.env',
    'services/socket-service/.env',
    'services/voice-service/.env',
  ],
  GATEWAY_INTERNAL_TOKEN: [
    '.env',
    'api-gateway/.env',
    'services/ai-project-planning-service/.env',
    'services/auth-service/.env',
    'services/chat-service/.env',
    'services/organization-service/.env',
    'services/project-service/.env',
    'services/role-permission-service/.env',
    'services/voice-service/.env',
  ],
  USER_SERVICE_INTERNAL_TOKEN: [
    '.env',
    'services/auth-service/.env',
    'services/chat-service/.env',
    'services/organization-service/.env',
    'services/socket-service/.env',
    'services/user-service/.env',
    'services/voice-service/.env',
  ],
  CHAT_INTERNAL_TOKEN: [
    '.env',
    'services/chat-service/.env',
    'services/organization-service/.env',
    'services/project-service/.env',
    'services/voice-service/.env',
  ],
  NOTIFICATION_INTERNAL_TOKEN: [
    '.env',
    'services/notification-service/.env',
    'services/chat-service/.env',
    'services/organization-service/.env',
    'services/project-service/.env',
    'services/role-permission-service/.env',
  ],
  REALTIME_INTERNAL_TOKEN: [
    '.env',
    'services/chat-service/.env',
    'services/socket-service/.env',
    'services/voice-service/.env',
  ],
  REDIS_PASSWORD: ['.env'],
  RABBITMQ_URL: [
    '.env',
    'services/ai-project-planning-service/.env',
    'services/chat-service/.env',
    'services/notification-service/.env',
    'services/organization-service/.env',
    'services/project-service/.env',
    'services/socket-service/.env',
    'services/voice-service/.env',
  ],
  MINIO_ACCESS_KEY: ['.env', 'services/user-service/.env', 'services/voice-service/.env'],
  MINIO_SECRET_KEY: ['.env', 'services/user-service/.env', 'services/voice-service/.env'],
  ENCRYPTION_MASTER_KEY: [
    'services/user-service/.env',
    'services/chat-service/.env',
    'services/notification-service/.env',
  ],
};

const HISTORY_COMPARE_KEYS = [
  'JWT_SECRET',
  'GATEWAY_INTERNAL_TOKEN',
  'USER_SERVICE_INTERNAL_TOKEN',
  'CHAT_INTERNAL_TOKEN',
  'NOTIFICATION_INTERNAL_TOKEN',
  'REALTIME_INTERNAL_TOKEN',
  'REDIS_PASSWORD',
  'RABBITMQ_PASS',
  'MINIO_SECRET_KEY',
  'ENCRYPTION_MASTER_KEY',
  'DASHSCOPE_API_KEY',
];

const args = new Set(process.argv.slice(2));
const vsHistory = args.has('--vs-history') || args.has('--require-rotated');
const requireRotated = args.has('--require-rotated');
const checkDocker = args.has('--check-docker');

function parseEnvFile(filePath) {
  const abs = path.join(ROOT, filePath);
  if (!fs.existsSync(abs)) return null;
  const out = {};
  for (const line of fs.readFileSync(abs, 'utf8').split(/\r?\n/)) {
    if (!line || line.trim().startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function fp(value) {
  if (!value) return null;
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 10);
}

function loadHistoryEnv(gitPath) {
  try {
    // Use ~1 (not ^) — ^ is shell-metachar on Windows.
    const text = execSync(`git show "a016eb9c~1:${gitPath}"`, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
    });
    const out = {};
    for (const line of text.split(/\r?\n/)) {
      if (!line || line.trim().startsWith('#') || !line.includes('=')) continue;
      const i = line.indexOf('=');
      const k = line.slice(0, i).trim();
      let v = line.slice(i + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      out[k] = v;
    }
    return out;
  } catch {
    return null;
  }
}

let failed = false;

function fail(msg) {
  failed = true;
  console.error(`FAIL: ${msg}`);
}

function ok(msg) {
  console.log(`OK: ${msg}`);
}

console.log('=== Env secret sync check ===\n');

for (const [key, files] of Object.entries(SYNC_GROUPS)) {
  const present = [];
  for (const file of files) {
    const env = parseEnvFile(file);
    if (!env) {
      fail(`${key}: missing file ${file}`);
      continue;
    }
    const val = env[key];
    if (!val) {
      fail(`${key}: EMPTY/MISSING in ${file}`);
      continue;
    }
    present.push({ file, len: val.length, fp: fp(val) });
  }
  if (!present.length) continue;
  const fps = new Set(present.map((p) => p.fp));
  if (fps.size > 1) {
    fail(`${key}: divergent fingerprints across files`);
    for (const p of present) console.error(`  ${p.file} len=${p.len} fp=${p.fp}`);
  } else {
    ok(`${key}: sync (${present.length} files, len=${present[0].len}, fp=${present[0].fp})`);
  }
}

const root = parseEnvFile('.env') || {};
const gw = root.GATEWAY_INTERNAL_TOKEN || '';
const notif = root.NOTIFICATION_INTERNAL_TOKEN || '';
if (gw && notif && gw === notif) {
  fail('NOTIFICATION_INTERNAL_TOKEN === GATEWAY_INTERNAL_TOKEN (must differ after Phase A)');
} else if (gw && notif) {
  ok('NOTIFICATION_INTERNAL_TOKEN ≠ GATEWAY_INTERNAL_TOKEN');
}

const encFps = new Set();
for (const file of SYNC_GROUPS.ENCRYPTION_MASTER_KEY) {
  const env = parseEnvFile(file);
  if (env?.ENCRYPTION_MASTER_KEY) encFps.add(fp(env.ENCRYPTION_MASTER_KEY));
}
if (encFps.size === 1) ok('ENCRYPTION_MASTER_KEY present & synced (do not rotate in this plan)');

if (vsHistory) {
  console.log('\n=== vs git history a016eb9c^ ===');
  const histRoot = loadHistoryEnv('.env') || {};
  const histGw = loadHistoryEnv('api-gateway/.env') || {};
  const histUser = loadHistoryEnv('services/user-service/.env') || {};
  const histMap = { ...histRoot, ...histGw, ...histUser };

  for (const key of HISTORY_COMPARE_KEYS) {
    let current = null;
    if (key === 'JWT_SECRET') current = parseEnvFile('api-gateway/.env')?.JWT_SECRET || root.JWT_SECRET;
    else if (key === 'ENCRYPTION_MASTER_KEY') {
      current = parseEnvFile('services/user-service/.env')?.ENCRYPTION_MASTER_KEY;
    } else current = root[key] || parseEnvFile('api-gateway/.env')?.[key];

    const hist = histMap[key] || histGw[key] || histUser[key] || '';
    if (!current) {
      console.log(`SKIP: ${key} not set locally`);
      continue;
    }
    if (!hist) {
      console.log(`INFO: ${key} not in sampled history`);
      continue;
    }
    const same = current === hist;
    if (key === 'ENCRYPTION_MASTER_KEY') {
      if (same) ok(`${key}: SAME as history (expected — deferred)`);
      else fail(`${key}: CHANGED vs history (plan says keep)`);
      continue;
    }
    if (same) {
      if (requireRotated) fail(`${key}: still SAME as history (not rotated)`);
      else console.log(`WARN: ${key}: SAME as history`);
    } else {
      ok(`${key}: ROTATED vs history`);
    }
  }
}

if (checkDocker) {
  console.log('\n=== Docker yml secret hardcode scan ===');
  const ymls = ['docker-stack.yml', 'docker-compose.core.yml', 'docker-compose.infra.yml'];
  const bad = [];
  for (const yml of ymls) {
    const abs = path.join(ROOT, yml);
    if (!fs.existsSync(abs)) continue;
    const text = fs.readFileSync(abs, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*#/.test(line)) continue;
      // Hardcoded secret-like assignment (not ${VAR})
      if (
        /(PASSWORD|SECRET|TOKEN|API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9_+\-\/=]{12,}/i.test(line) &&
        !/\$\{/.test(line)
      ) {
        bad.push(`${yml}: ${line.trim().slice(0, 80)}`);
      }
    }
  }
  if (bad.length) {
    for (const b of bad) fail(`docker hardcode: ${b}`);
  } else {
    ok('No plaintext secret hardcodes in docker yml (only ${VAR} / DNS defaults)');
  }
}

console.log('');
if (failed) {
  console.error('Result: FAILED');
  process.exit(1);
}
console.log('Result: PASSED');
process.exit(0);
