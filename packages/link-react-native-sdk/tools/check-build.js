import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Verifies the publishable dist/ after `pnpm build`: every entry point is
// compiled with its declaration, the rewritten manifest points at them, and no
// test code or source maps of tests leaked into the package.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const failures = [];

const required = [
  'package.json',
  'README.md',
  'LICENSE',
  'index.js',
  'index.d.ts',
  'LinkModal.js',
  'LinkModal.d.ts',
  'url.js',
  'navigation.js',
  'bridge.js',
  'version.js',
];
for (const file of required) {
  if (!fs.existsSync(path.join(dist, file))) {
    failures.push(`missing ${file}`);
  }
}

if (fs.existsSync(path.join(dist, 'package.json'))) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'package.json'), 'utf8'));
  for (const field of ['main', 'module', 'react-native', 'types']) {
    const target = manifest[field];
    if (!target || !fs.existsSync(path.join(dist, target))) {
      failures.push(`package.json "${field}" does not point at a built file (${target})`);
    }
  }
  for (const field of ['scripts', 'devDependencies', 'files']) {
    if (field in manifest) {
      failures.push(`package.json still has "${field}"`);
    }
  }
}

const walk = dir =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap(entry =>
          entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
        )
    : [];
for (const file of walk(dist)) {
  if (/(\.test\.|__tests__|__mocks__)/.test(file)) {
    failures.push(`test code shipped: ${path.relative(dist, file)}`);
  }
}

if (failures.length > 0) {
  console.error(`Build check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('Build verified');
