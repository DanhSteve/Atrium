#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

const root = join(import.meta.dirname, '..');
const targets = [
  join(root, 'api-gateway', 'package.json'),
  ...readdirSync(join(root, 'services'))
    .map((d) => join(root, 'services', d, 'package.json'))
    .filter((p) => existsSync(p)),
];

for (const pkgPath of targets) {
  const rel = pkgPath.includes('api-gateway') ? 'file:../shared' : 'file:../../shared';
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.dependencies = pkg.dependencies || {};
  pkg.dependencies['@enterprise/shared'] = rel;
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log('updated', pkgPath);
}
