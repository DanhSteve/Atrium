#!/usr/bin/env node
/**
 * Codemod: /shared và relative shared paths → @enterprise/shared + service clients.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

const root = join(import.meta.dirname, '..');
const SCAN_DIRS = [
  join(root, 'api-gateway'),
  join(root, 'services'),
  join(root, 'shared'),
];

const DOMAIN_BARREL = new Set([
  'emitRealtimeEvent',
  'fetchUserProfileByIdInternal',
  'firebaseStorage',
  'friendWebhook',
  'taskWebhook',
  'roleWebhook',
  'sendWebhook',
  'meetingWebhook',
  'documentWebhook',
  'chatWebhook',
  'organizationWebhook',
]);

/** @type {Record<string, { realtime?: boolean, userService?: boolean, webhook?: boolean, firebase?: boolean }>} */
const SERVICE_CLIENTS = {
  'chat-service': { realtime: true, userService: true, firebase: true },
  'friend-service': { realtime: true, userService: true, webhook: true },
  'notification-service': { realtime: true },
  'organization-service': { realtime: true },
  'task-service': { realtime: true, userService: true, webhook: true, firebase: true },
  'voice-service': { realtime: true, userService: true },
  'document-service': { userService: true },
  'role-permission-service': { webhook: true },
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

function detectService(filePath) {
  const rel = relative(root, filePath).replace(/\\/g, '/');
  const m = rel.match(/^services\/([^/]+)\//);
  return m ? m[1] : null;
}

function clientPath(filePath, clientFile) {
  const dir = filePath.replace(/\\/g, '/').split('/').slice(0, -1);
  const depth = dir.length - (filePath.includes('services/') ? 3 : 2); // services/x/src/... or api-gateway/src/...
  const relFromSrc = filePath.replace(/\\/g, '/');
  let prefix = '../';
  if (relFromSrc.includes('/workers/')) prefix = '../clients/';
  else if (relFromSrc.includes('/controllers/')) prefix = '../clients/';
  else if (relFromSrc.includes('/services/') && relFromSrc.match(/services\/[^/]+\/src\/services\//)) prefix = '../clients/';
  else if (relFromSrc.includes('/utils/')) prefix = '../clients/';
  else if (relFromSrc.includes('/src/')) {
    const afterSrc = relFromSrc.split('/src/')[1];
    const levels = afterSrc.split('/').length - 1;
    prefix = `${'../'.repeat(levels)}clients/`;
  }
  if (clientFile.startsWith('firebase')) {
    if (relFromSrc.includes('/workers/')) return '../utils/firebaseStorage';
    if (relFromSrc.includes('/controllers/')) return '../utils/firebaseStorage';
    if (relFromSrc.includes('/services/')) return '../utils/firebaseStorage';
    if (relFromSrc.includes('/utils/')) return './firebaseStorage';
  }
  return `${prefix}${clientFile}`;
}

function resolveClientImport(filePath, kind) {
  const svc = detectService(filePath);
  const map = {
    realtime: 'realtime.client',
    userService: 'userService.client',
    webhook: 'webhook.client',
    firebase: 'firebaseStorage',
  };
  const file = kind === 'firebase' ? 'firebaseStorage' : `${map[kind]}.js`;
  if (kind === 'firebase') {
    const rel = relative(root, filePath).replace(/\\/g, '/');
    const parts = rel.split('/');
    const srcIdx = parts.indexOf('src');
    if (srcIdx >= 0) {
      const depth = parts.length - srcIdx - 2;
      const up = '../'.repeat(Math.max(1, depth));
      return `${up}utils/firebaseStorage`;
    }
  }
  const rel = relative(root, filePath).replace(/\\/g, '/');
  const parts = rel.split('/');
  const srcIdx = parts.indexOf('src');
  const depth = parts.length - srcIdx - 2;
  const up = '../'.repeat(Math.max(1, depth));
  return `${up}clients/${kind === 'firebase' ? 'firebaseStorage' : `${map[kind]}`}`;
}

function transformContent(content, filePath) {
  let out = content;
  const svc = detectService(filePath);
  const clients = svc ? SERVICE_CLIENTS[svc] : null;

  out = out.replace(/require\((['"])\/shared\/([^'"]+)\1\)/g, "require('@enterprise/shared/$2')");
  out = out.replace(/require\((['"])\/shared\1\)/g, "require('@enterprise/shared')");

  out = out.replace(/require\((['"])(?:\.\.\/)+shared\/([^'"]+)\1\)/g, "require('@enterprise/shared/$2')");

  if (clients) {
    const needed = new Set();
    if (clients.realtime && /\bemitRealtimeEvent\b/.test(out)) needed.add('realtime');
    if (clients.userService && /\bfetchUserProfileByIdInternal\b/.test(out)) needed.add('userService');
    if (clients.webhook) {
      if (/\bfriendWebhook\b/.test(out)) needed.add('webhook');
      if (/\btaskWebhook\b/.test(out)) needed.add('webhook');
      if (/\broleWebhook\b/.test(out)) needed.add('webhook');
    }
    if (clients.firebase && /\bfirebaseStorage\b/.test(out)) needed.add('firebase');

    for (const kind of needed) {
      const importPath = resolveClientImport(filePath, kind);
      if (kind === 'realtime') {
        out = out.replace(
          /const\s*\{([^}]*)\bemitRealtimeEvent\b([^}]*)\}\s*=\s*require\(['"]@enterprise\/shared['"]\);?/g,
          (m, a, b) => {
            const rest = `${a}${b}`.replace(/,\s*,/g, ',').replace(/^\s*,|,\s*$/g, '').trim();
            const lines = [`const { emitRealtimeEvent } = require('${importPath}');`];
            if (rest) lines.push(`const { ${rest} } = require('@enterprise/shared');`);
            return lines.join('\n');
          }
        );
        if (!out.includes(`require('${importPath}')`) && !out.includes(`require("${importPath}")`)) {
          if (/\bemitRealtimeEvent\b/.test(out) && !/require\([^)]*realtime/.test(out)) {
            out = `const { emitRealtimeEvent } = require('${importPath}');\n${out}`;
          }
        }
      }
      if (kind === 'userService') {
        out = out.replace(
          /const\s*\{([^}]*)\bfetchUserProfileByIdInternal\b([^}]*)\}\s*=\s*require\(['"]@enterprise\/shared['"]\);?/g,
          (m, a, b) => {
            const rest = `${a}${b}`.replace(/,\s*,/g, ',').replace(/^\s*,|,\s*$/g, '').trim();
            const lines = [`const { fetchUserProfileByIdInternal } = require('${importPath}');`];
            if (rest) lines.push(`const { ${rest} } = require('@enterprise/shared');`);
            return lines.join('\n');
          }
        );
        out = out.replace(
          /const\s*\{[^}]*\}\s*=\s*require\(['"]@enterprise\/shared\/utils\/userServiceInternal['"]\);?/g,
          `const { fetchUserProfileByIdInternal } = require('${importPath}');`
        );
        if (/\bfetchUserProfileByIdInternal\b/.test(out) && !/userService/.test(out.split('fetchUserProfileByIdInternal')[0].slice(-80))) {
          if (!out.includes('fetchUserProfileByIdInternal } = require')) {
            out = `const { fetchUserProfileByIdInternal } = require('${importPath}');\n${out}`;
          }
        }
      }
      if (kind === 'webhook') {
        const names = [];
        if (/\bfriendWebhook\b/.test(out)) names.push('friendWebhook');
        if (/\btaskWebhook\b/.test(out)) names.push('taskWebhook');
        if (/\broleWebhook\b/.test(out)) names.push('roleWebhook');
        if (names.length) {
          out = out.replace(
            /const\s*\{([^}]*)\b(friendWebhook|taskWebhook|roleWebhook)\b([^}]*)\}\s*=\s*require\(['"]@enterprise\/shared['"]\);?/g,
            (m, a, wh, b) => {
              const rest = `${a}${b}`.replace(/,\s*,/g, ',').replace(/^\s*,|,\s*$/g, '').replace(new RegExp(`\\b${wh}\\b,?`), '').trim();
              const lines = [`const { ${names.join(', ')} } = require('${importPath}');`];
              if (rest) lines.push(`const { ${rest} } = require('@enterprise/shared');`);
              return lines.join('\n');
            }
          );
        }
      }
      if (kind === 'firebase') {
        out = out.replace(
          /const\s*\{([^}]*)\bfirebaseStorage\b([^}]*)\}\s*=\s*require\(['"]@enterprise\/shared['"]\);?/g,
          (m, a, b) => {
            const rest = `${a}${b}`.replace(/,\s*,/g, ',').replace(/^\s*,|,\s*$/g, '').trim();
            const lines = [`const firebaseStorage = require('${importPath}');`];
            if (rest) lines.push(`const { ${rest} } = require('@enterprise/shared');`);
            return lines.join('\n');
          }
        );
        out = out.replace(
          /const\s*\{\s*firebaseStorage\s*\}\s*=\s*require\(['"]@enterprise\/shared['"]\);?/g,
          `const firebaseStorage = require('${importPath}');`
        );
        out = out.replace(
          /const\s*\{\s*firebaseStorage\s*\}\s*=\s*require\(['"]@enterprise\/shared['"]\)/g,
          `const firebaseStorage = require('${importPath}')`
        );
      }
    }
  }

  return out;
}

let changed = 0;
const files = SCAN_DIRS.flatMap((d) => walk(d));
for (const file of files) {
  const before = readFileSync(file, 'utf8');
  const after = transformContent(before, file);
  if (after !== before) {
    writeFileSync(file, after);
    changed++;
    console.log('updated', relative(root, file));
  }
}
console.log(`\nDone. ${changed} file(s) updated.`);
