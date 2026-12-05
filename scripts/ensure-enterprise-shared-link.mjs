#!/usr/bin/env node
/**
 * Tạo node_modules/@enterprise/shared → repo shared/ (hoặc /shared trong Docker).
 * Chạy sau npm install — postinstall của từng service / api-gateway.
 */
import { existsSync, mkdirSync, rmSync, symlinkSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const serviceRoot = process.cwd();
const linkPath = join(serviceRoot, 'node_modules', '@enterprise', 'shared');

const sharedCandidates = [
  '/shared',
  resolve(repoRoot, 'shared'),
  resolve(serviceRoot, '../shared'),
  resolve(serviceRoot, '../../shared'),
];

const sharedDir = sharedCandidates.find((p) => existsSync(join(p, 'package.json')));
if (!sharedDir) {
  console.warn(`[ensure-enterprise-shared] Không tìm thấy shared/ (cwd=${serviceRoot}), bỏ qua.`);
  process.exit(0);
}

mkdirSync(dirname(linkPath), { recursive: true });
try {
  rmSync(linkPath, { recursive: true, force: true });
} catch {
  /* ignore */
}

const type = process.platform === 'win32' ? 'junction' : 'dir';
symlinkSync(resolve(sharedDir), linkPath, type);
console.log(`[ensure-enterprise-shared] ${linkPath} -> ${resolve(sharedDir)}`);
