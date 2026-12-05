#!/usr/bin/env node
/**
 * Xóa @enterprise/shared (file: dep) khỏi package-lock.json — tránh npm install lỗi
 * "Cannot read properties of undefined (reading 'extraneous')" khi Docker build.
 */
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');

function findLockfiles(dir, out = []) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    if (name.name === 'node_modules' || name.name === '.git') continue;
    const p = join(dir, name.name);
    if (name.name === 'package-lock.json') {
      out.push(join(dir, 'package-lock.json'));
    }
    findLockfiles(p, out);
  }
  const lock = join(dir, 'package-lock.json');
  try {
    readFileSync(lock);
    if (!out.includes(lock)) out.push(lock);
  } catch {
    /* no lock at this level */
  }
  return out;
}

function pruneLockfile(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const lock = JSON.parse(raw);
  if (!lock.packages) return false;

  let changed = false;
  const rootPkg = lock.packages[''];
  if (rootPkg?.dependencies?.['@enterprise/shared']) {
    delete rootPkg.dependencies['@enterprise/shared'];
    changed = true;
  }

  for (const key of Object.keys(lock.packages)) {
    if (
      key === '../../shared' ||
      key === '../shared' ||
      key === 'node_modules/@enterprise/shared' ||
      (key.endsWith('/shared') && lock.packages[key]?.name === '@enterprise/shared')
    ) {
      delete lock.packages[key];
      changed = true;
    }
  }

  if (changed) {
    writeFileSync(filePath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
  }
  return changed;
}

const locks = [
  join(root, 'api-gateway', 'package-lock.json'),
  ...findLockfiles(join(root, 'services')),
].filter((p) => {
  try {
    readFileSync(p);
    return true;
  } catch {
    return false;
  }
});

let n = 0;
for (const file of locks) {
  if (pruneLockfile(file)) {
    console.log(`[prune] ${file.replace(root + '/', '').replace(root + '\\', '')}`);
    n += 1;
  }
}
console.log(`[prune] Đã sửa ${n} lockfile(s).`);
