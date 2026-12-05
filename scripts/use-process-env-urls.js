/**
 * Đổi requireServiceUrl('KEY') → process.env.KEY (validate khi khai báo const ở đầu file).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (['node_modules', '.git', 'client', 'dist', 'build', 'scripts'].includes(ent.name)) continue;
      walk(p, out);
    } else if (ent.isFile() && ent.name.endsWith('.js')) {
      out.push(p);
    }
  }
  return out;
}

function declFor(key) {
  return [
    `const ${key} = String(process.env.${key} || '').trim().replace(/\\/+$/, '');`,
    `if (!${key}) throw new Error('Thiếu biến môi trường: ${key}');`,
  ];
}

function transform(src) {
  if (!src.includes('requireServiceUrl')) return src;

  let next = src
    .replace(/const\s*\{\s*requireServiceUrl\s*\}\s*=\s*require\(['"]\/shared\/utils\/serviceUrl['"]\);\s*\n?/g, '')
    .replace(/const\s*\{\s*requireServiceUrl\s*\}\s*=\s*require\(['"]\.\.\/utils\/serviceUrl['"]\);\s*\n?/g, '');

  const keys = new Set();
  next = next.replace(/requireServiceUrl\('([A-Z0-9_]+)'\)/g, (_, key) => {
    keys.add(key);
    return `__ENV_${key}__`;
  });

  if (!keys.size) return next;

  for (const key of keys) {
    const placeholder = `__ENV_${key}__`;
    const constRe = new RegExp(`const\\s+${key}\\s*=\\s*__ENV_${key}__\\s*;?`);
    if (constRe.test(next)) {
      next = next.replace(constRe, declFor(key).join('\n'));
      keys.delete(key);
      continue;
    }
    next = next.replaceAll(placeholder, `process.env.${key}`);
  }

  if (keys.size) {
    const lines = next.split('\n');
    let insertAt = 0;
    while (insertAt < lines.length && /^['"]use strict['"];?\s*$/.test(lines[insertAt].trim())) insertAt++;
    const block = [...keys].flatMap(declFor);
    lines.splice(insertAt, 0, ...block);
    next = lines.join('\n');
  }

  return next;
}

const files = [
  ...walk(path.join(ROOT, 'services')),
  ...walk(path.join(ROOT, 'shared/utils')),
  path.join(ROOT, 'api-gateway/src/config/services.js'),
].filter((f) => fs.existsSync(f) && !String(f).includes('serviceUrl.js'));

let n = 0;
for (const file of files) {
  const before = fs.readFileSync(file, 'utf8');
  const after = transform(before);
  if (after !== before) {
    fs.writeFileSync(file, after);
    n++;
    console.log('updated', path.relative(ROOT, file));
  }
}
console.log('total', n);
