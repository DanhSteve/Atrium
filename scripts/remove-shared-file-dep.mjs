#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';

const root = join(import.meta.dirname, '..');
const targets = [
  join(root, 'api-gateway', 'package.json'),
  ...readdirSync(join(root, 'services'))
    .map((d) => join(root, 'services', d, 'package.json'))
    .filter((p) => existsSync(p)),
];

for (const pkgPath of targets) {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  if (pkg.dependencies?.['@enterprise/shared']) {
    delete pkg.dependencies['@enterprise/shared'];
  }
  const postinstall = pkgPath.includes('api-gateway')
    ? 'node ../shared/postinstall-link.cjs'
    : 'node ../../shared/postinstall-link.cjs';
  pkg.scripts = pkg.scripts || {};
  if (pkg.scripts.postinstall !== postinstall) {
    pkg.scripts.postinstall = postinstall;
  }
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log('updated', pkgPath);
}
