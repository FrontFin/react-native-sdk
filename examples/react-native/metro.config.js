const path = require('node:path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');
const sdkRoot = path.resolve(workspaceRoot, 'packages/link-react-native-sdk');

// The SDK keeps its own devDependency copies of these for tests. The app must
// bundle exactly one copy of each — the example's — or React and the native
// modules end up duplicated.
const singletons = [
  'react',
  'react-native',
  'react-native-safe-area-context',
  'react-native-webview',
];

const escapeRegExp = value => value.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&');

/**
 * Metro configuration for a pnpm workspace. pnpm symlinks every dependency into
 * the workspace's node_modules/.pnpm store, and the SDK resolves to its src/
 * during development, so Metro watches the whole workspace. Shared packages are
 * resolved from the example's node_modules only.
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [workspaceRoot],
  resolver: {
    nodeModulesPaths: [path.resolve(projectRoot, 'node_modules')],
    extraNodeModules: Object.fromEntries(
      singletons.map(name => [name, path.resolve(projectRoot, 'node_modules', name)]),
    ),
    blockList: singletons.map(
      name => new RegExp(`^${escapeRegExp(path.join(sdkRoot, 'node_modules', name))}\\/.*$`),
    ),
  },
};

module.exports = mergeConfig(getDefaultConfig(projectRoot), config);
