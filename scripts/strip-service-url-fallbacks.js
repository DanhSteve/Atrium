/**
 * One-shot: thay process.env.X || 'http://*-service:port' bằng requireServiceUrl('X').
 * Chạy: node scripts/strip-service-url-fallbacks.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const IMPORT = "const { requireServiceUrl } = require('/shared/utils/serviceUrl');";

const ENV_KEYS = [
  'AUTH_SERVICE_URL',
  'USER_SERVICE_URL',
  'FRIEND_SERVICE_URL',
  'ORGANIZATION_SERVICE_URL',
  'ROLE_PERMISSION_SERVICE_URL',
  'CHAT_SERVICE_URL',
  'VOICE_SERVICE_URL',
  'TASK_SERVICE_URL',
  'AI_TASK_SERVICE_URL',
  'DOCUMENT_SERVICE_URL',
  'NOTIFICATION_SERVICE_URL',
  'SOCKET_SERVICE_URL',
  'WEBHOOK_SERVICE_URL',
  'MEILI_HOST',
  'OLLAMA_BASE_URL',
];

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (['node_modules', '.git', 'client', 'dist', 'build'].includes(ent.name)) continue;
      walk(p, out);
    } else if (ent.isFile() && ent.name.endsWith('.js')) {
      out.push(p);
    }
  }
  return out;
}

const skipRel = new Set([
  'shared/utils/serviceUrl.js',
  'api-gateway/src/utils/serviceUrl.js',
  'api-gateway/src/config/services.js',
  'scripts/strip-service-url-fallbacks.js',
]);

function transform(src) {
  let next = src;
  for (const key of ENV_KEYS) {
    const fallbackRe = new RegExp(
      `process\\.env\\.${key}\\s*\\|\\|\\s*['"][^'"]+['"]`,
      'g'
    );
    next = next.replace(fallbackRe, `requireServiceUrl('${key}')`);
  }
  next = next.replace(
    /\(requireServiceUrl\('([A-Z0-9_]+)'\)\)\.replace\(\s*\/\\\/\$\/,\s*''\s*\)/g,
    "requireServiceUrl('$1')"
  );
  next = next.replace(
    /String\(requireServiceUrl\('([A-Z0-9_]+)'\)\)\.replace\(\s*\/\\\/\$\/,\s*''\s*\)/g,
    "requireServiceUrl('$1')"
  );
  next = next.replace(
    /requireServiceUrl\('([A-Z0-9_]+)'\)\.replace\(\s*\/\\\/\+\$\/,\s*''\s*\)/g,
    "requireServiceUrl('$1')"
  );
  next = next.replace(
    /requireServiceUrl\('([A-Z0-9_]+)'\)\.replace\(\s*\/\\\/\$\/,\s*''\s*\)/g,
    "requireServiceUrl('$1')"
  );
  next = next.replace(
    /requireServiceUrl\('([A-Z0-9_]+)'\)\)\s*\.replace\(\s*\n\s*\/\\\/\$\/,\s*''\s*\n\s*\)/g,
    "requireServiceUrl('$1')"
  );
  return next;
}

const files = walk(path.join(ROOT, 'services'))
  .concat(walk(path.join(ROOT, 'shared/utils')))
  .filter((f) => !skipRel.has(path.relative(ROOT, f).replace(/\\/g, '/')));

let changed = 0;
for (const file of files) {
  const before = fs.readFileSync(file, 'utf8');
  let src = transform(before);
  if (src === before) continue;

  if (src.includes('requireServiceUrl(') && !src.includes("require('/shared/utils/serviceUrl')")) {
    const lines = src.split('\n');
    let insertAt = 0;
    while (insertAt < lines.length && /^['"]use strict['"];?\s*$/.test(lines[insertAt].trim())) insertAt++;
    while (insertAt < lines.length && lines[insertAt].trim().startsWith('//')) insertAt++;
    lines.splice(insertAt, 0, IMPORT);
    src = lines.join('\n');
  }

  fs.writeFileSync(file, src);
  changed++;
  console.log('updated', path.relative(ROOT, file));
}
console.log('total', changed);
