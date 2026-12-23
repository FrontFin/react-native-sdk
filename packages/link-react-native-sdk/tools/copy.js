import fs from 'node:fs';

// Rewrites package.json for the published package. The dev-mode package.json
// (checked into the repo) points `main` and `react-native` straight at the TS
// source so the example app gets live source with no build step; this script
// produces the version that actually ships in dist/, pointing at the compiled
// output instead. `npm publish` runs from inside dist/.
const packageModel = JSON.parse(fs.readFileSync('package.json', 'utf8'));

delete packageModel.scripts;
delete packageModel.devDependencies;
delete packageModel.private;
// dist/ IS the package root once published, so every file in it ships. A
// "files" allowlist naming dist would exclude everything.
delete packageModel.files;

packageModel.main = './index.js';
packageModel.module = './index.js';
packageModel['react-native'] = './index.js';
packageModel.types = './index.d.ts';

// `types` must precede `default`: conditions resolve top-down, first match wins.
packageModel.exports = {
  '.': {
    types: './index.d.ts',
    default: './index.js',
  },
  './package.json': './package.json',
};

fs.writeFileSync('dist/package.json', `${JSON.stringify(packageModel, null, 2)}\n`);
console.log('package.json was copied to ./dist folder');

// dist/ is the package root once published, so README and LICENSE have to be
// copied in explicitly. The manifest asserts "license": "MIT", and a package
// making that claim with no licence text is a compliance problem. The repo has
// one README, at the root, and it is also the npm page.
const files = [
  ['../../README.md', 'README.md'],
  ['../../LICENSE', 'LICENSE'],
];
for (const [from, to] of files) {
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, `dist/${to}`);
    console.log(`${to} was copied to ./dist folder`);
  }
}
