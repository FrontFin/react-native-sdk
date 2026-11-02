import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Generates src/version.ts from package.json so the SDK reports its real
// version in the `meshSDKSpecs` handshake, which the Link UI forwards as the
// X-SDK-Version header and Datadog reports on. A hardcoded constant here goes
// stale the first time the package is released and cannot be corrected without
// publishing again, since npm versions are immutable.
//
// The generated file is gitignored. It is produced by the root `postinstall`
// for normal local installs, and by an explicit CI step — CI installs with
// --ignore-scripts, so no lifecycle script runs there.
// Resolved from this file's own location, not the working directory: invoking
// it as `node packages/link-react-native-sdk/tools/update-version.js` from the repo root
// would otherwise read the ROOT package.json and create a top-level src/.
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(packageRoot, 'package.json');
const outputPath = path.join(packageRoot, 'src', 'version.ts');

const { version } = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

const contents = `// GENERATED FILE — do not edit, and do not commit.
// Written by tools/update-version.js from package.json.
export const sdkVersion = '${version}'
`;

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, contents);
console.log(`src/version.ts written with version ${version}`);
