#!/usr/bin/env node
/**
 * Rotate Atrium secrets across .env files (local only — never commit).
 * Never prints secret values.
 *
 * Usage:
 *   node scripts/rotate-secrets.mjs --phase A --dry-run
 *   node scripts/rotate-secrets.mjs --phase A
 *   node scripts/rotate-secrets.mjs --phase B
 *   node scripts/rotate-secrets.mjs --phase C --atlas-password <new>
 *   node scripts/rotate-secrets.mjs --backup-only
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = { phase: null, dryRun: false, backupOnly: false, atlasPassword: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--backup-only') out.backupOnly = true;
    else if (a === '--phase') out.phase = String(argv[++i] || '').toUpperCase();
    else if (a === '--atlas-password') out.atlasPassword = argv[++i];
  }
  return out;
}

function randToken(bytes = 32, prefix = '') {
  return `${prefix}${crypto.randomBytes(bytes).toString('hex')}`;
}

function randPassword(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function parseEnvText(text) {
  const lines = text.split(/\r?\n/);
  const map = new Map();
  const order = [];
  for (const line of lines) {
    if (!line || line.trim().startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    const k = line.slice(0, i).trim();
    if (!map.has(k)) order.push(k);
    map.set(k, line.slice(i + 1));
  }
  return { lines, map, order };
}

function setKeyInLines(lines, key, value) {
  let found = false;
  const next = lines.map((line) => {
    if (!line || line.trim().startsWith('#') || !line.includes('=')) return line;
    const i = line.indexOf('=');
    const k = line.slice(0, i).trim();
    if (k !== key) return line;
    found = true;
    return `${key}=${value}`;
  });
  if (!found) {
    // insert near related keys or append
    next.push(`${key}=${value}`);
  }
  return next;
}

function readEnv(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return null;
  return { abs, rel, text: fs.readFileSync(abs, 'utf8') };
}

function writeEnv(abs, text, dryRun) {
  if (dryRun) {
    console.log(`DRY: would write ${path.relative(ROOT, abs)}`);
    return;
  }
  fs.writeFileSync(abs, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
  console.log(`WROTE ${path.relative(ROOT, abs)}`);
}

function updateFiles(fileList, updates, dryRun) {
  for (const rel of fileList) {
    const file = readEnv(rel);
    if (!file) {
      // create minimal file if needed (notification-service)
      if (dryRun) {
        console.log(`DRY: would create ${rel}`);
        continue;
      }
      const dir = path.dirname(path.join(ROOT, rel));
      fs.mkdirSync(dir, { recursive: true });
      let text = Object.entries(updates)
        .map(([k, v]) => `${k}=${v}`)
        .join('\n');
      writeEnv(path.join(ROOT, rel), text, false);
      continue;
    }
    let lines = file.text.split(/\r?\n/);
    // drop trailing empty from split
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    for (const [k, v] of Object.entries(updates)) {
      lines = setKeyInLines(lines, k, v);
    }
    writeEnv(file.abs, `${lines.join('\n')}\n`, dryRun);
  }
}

function backupAll(dryRun) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(ROOT, `env-backup-${stamp}`);
  if (dryRun) {
    console.log(`DRY: would backup to ${path.basename(dest)}`);
    return dest;
  }
  fs.mkdirSync(dest, { recursive: true });
  const paths = [
    '.env',
    'api-gateway/.env',
    'client/.env',
    ...fs
      .readdirSync(path.join(ROOT, 'services'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `services/${d.name}/.env`),
  ];
  for (const rel of paths) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const target = path.join(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(abs, target);
  }
  // ensure gitignore
  const gi = path.join(ROOT, '.gitignore');
  if (fs.existsSync(gi)) {
    const g = fs.readFileSync(gi, 'utf8');
    if (!g.includes('env-backup-')) {
      fs.appendFileSync(gi, '\n# Local secret rotation backups (never commit)\nenv-backup-*/\n');
    }
  }
  console.log(`BACKUP ${path.basename(dest)}`);
  return dest;
}

function patchMongoUriPassword(uri, newPassword) {
  // mongodb+srv://user:pass@host/db?... or mongodb://
  const m = String(uri || '').match(/^(mongodb(?:\+srv)?:\/\/)([^:/@]+):([^@]+)@(.+)$/);
  if (!m) return null;
  const user = decodeURIComponent(m[2]);
  const encodedPass = encodeURIComponent(newPassword);
  return `${m[1]}${encodeURIComponent(user)}:${encodedPass}@${m[4]}`;
}

function getEnvValue(rel, key) {
  const file = readEnv(rel);
  if (!file) return '';
  for (const line of file.text.split(/\r?\n/)) {
    if (!line || line.trim().startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    if (line.slice(0, i).trim() === key) {
      let v = line.slice(i + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      return v;
    }
  }
  return '';
}

function phaseA(dryRun) {
  const jwt = randToken(32);
  const gateway = `gw_${randToken(24)}`;
  const userTok = `user_${randToken(20)}`;
  const chatTok = `chat_${randToken(20)}`;
  const notifTok = `notif_${randToken(24)}`;
  const realtimeTok = `rt_${randToken(20)}`;

  console.log('Phase A: rotating JWT + internal tokens (NOTIFICATION independent)');

  updateFiles(
    [
      '.env',
      'api-gateway/.env',
      'services/auth-service/.env',
      'services/chat-service/.env',
      'services/role-permission-service/.env',
      'services/socket-service/.env',
      'services/voice-service/.env',
    ],
    { JWT_SECRET: jwt },
    dryRun
  );

  updateFiles(
    [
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
    { GATEWAY_INTERNAL_TOKEN: gateway },
    dryRun
  );

  updateFiles(
    [
      '.env',
      'services/auth-service/.env',
      'services/chat-service/.env',
      'services/organization-service/.env',
      'services/socket-service/.env',
      'services/user-service/.env',
      'services/voice-service/.env',
    ],
    { USER_SERVICE_INTERNAL_TOKEN: userTok },
    dryRun
  );

  updateFiles(
    [
      '.env',
      'services/chat-service/.env',
      'services/organization-service/.env',
      'services/project-service/.env',
      'services/voice-service/.env',
    ],
    { CHAT_INTERNAL_TOKEN: chatTok },
    dryRun
  );

  updateFiles(
    [
      '.env',
      'services/notification-service/.env',
      'services/chat-service/.env',
      'services/organization-service/.env',
      'services/project-service/.env',
      'services/role-permission-service/.env',
    ],
    { NOTIFICATION_INTERNAL_TOKEN: notifTok },
    dryRun
  );

  updateFiles(
    [
      '.env',
      'services/chat-service/.env',
      'services/socket-service/.env',
      'services/voice-service/.env',
    ],
    { REALTIME_INTERNAL_TOKEN: realtimeTok },
    dryRun
  );

  console.log('Phase A updates queued/written.');
}

function phaseB(dryRun) {
  console.log('Phase B: rotating Redis / RabbitMQ / MinIO');
  const redisPass = `redis_${randPassword(18)}`;
  const rabbitUser = getEnvValue('.env', 'RABBITMQ_USER') || 'atrium';
  const rabbitPass = `rmq_${randPassword(18)}`;
  const rabbitUrl = `amqp://${encodeURIComponent(rabbitUser)}:${encodeURIComponent(rabbitPass)}@rabbitmq:5672`;
  const minioAccess = `atrium${crypto.randomBytes(4).toString('hex')}`;
  const minioSecret = randPassword(24);

  updateFiles(['.env'], {
    REDIS_PASSWORD: redisPass,
    REDIS_USE_AUTH: 'true',
    RABBITMQ_USER: rabbitUser,
    RABBITMQ_PASS: rabbitPass,
    RABBITMQ_URL: rabbitUrl,
    MINIO_ACCESS_KEY: minioAccess,
    MINIO_SECRET_KEY: minioSecret,
  }, dryRun);

  updateFiles(
    [
      'services/ai-project-planning-service/.env',
      'services/chat-service/.env',
      'services/notification-service/.env',
      'services/organization-service/.env',
      'services/project-service/.env',
      'services/socket-service/.env',
      'services/voice-service/.env',
    ],
    { RABBITMQ_URL: rabbitUrl },
    dryRun
  );

  updateFiles(
    ['.env', 'services/user-service/.env', 'services/voice-service/.env'],
    { MINIO_ACCESS_KEY: minioAccess, MINIO_SECRET_KEY: minioSecret },
    dryRun
  );

  // local mongo init password (compose infra only)
  updateFiles(['.env'], { MONGO_INITDB_ROOT_PASSWORD: randPassword(20) }, dryRun);

  console.log('Phase B updates queued/written.');
  console.log('NOTE: Restart Redis/Rabbit/MinIO with matching credentials after this.');
}

function phaseC(dryRun, atlasPassword) {
  if (!atlasPassword) {
    console.error('Phase C requires --atlas-password <newPassword> (set the same password in Atlas UI first or immediately after).');
    process.exit(2);
  }
  console.log('Phase C: patching MONGODB_URI / CHAT_MONGODB_URI password segments');
  const mongoFiles = [
    'services/ai-project-planning-service/.env',
    'services/auth-service/.env',
    'services/chat-service/.env',
    'services/notification-service/.env',
    'services/organization-service/.env',
    'services/project-service/.env',
    'services/role-permission-service/.env',
    'services/user-service/.env',
    'services/voice-service/.env',
  ];

  for (const rel of mongoFiles) {
    const file = readEnv(rel);
    if (!file) {
      console.log(`SKIP missing ${rel}`);
      continue;
    }
    let lines = file.text.split(/\r?\n/);
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    let changed = false;
    for (const key of ['MONGODB_URI', 'CHAT_MONGODB_URI', 'AI_PROJECT_PLANNING_MONGODB_URI']) {
      const cur = getEnvValue(rel, key);
      if (!cur) continue;
      const next = patchMongoUriPassword(cur, atlasPassword);
      if (!next) {
        console.error(`FAIL: cannot parse ${key} in ${rel}`);
        process.exit(1);
      }
      lines = setKeyInLines(lines, key, next);
      changed = true;
    }
    if (changed) writeEnv(file.abs, `${lines.join('\n')}\n`, dryRun);
  }
  console.log('Phase C updates queued/written.');
}

const opts = parseArgs(process.argv.slice(2));
backupAll(opts.dryRun);
if (opts.backupOnly) process.exit(0);

if (!opts.phase || !['A', 'B', 'C'].includes(opts.phase)) {
  console.error('Usage: node scripts/rotate-secrets.mjs --phase A|B|C [--dry-run] [--atlas-password ...]');
  process.exit(2);
}

if (opts.phase === 'A') phaseA(opts.dryRun);
if (opts.phase === 'B') phaseB(opts.dryRun);
if (opts.phase === 'C') phaseC(opts.dryRun, opts.atlasPassword);

console.log('Done.');
