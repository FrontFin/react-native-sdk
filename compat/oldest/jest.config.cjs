// Same as the SDK's Jest config, but on the React Native 0.76 preset, which still
// ships inside `react-native`, and with npm's flat node_modules.
module.exports = {
  preset: 'react-native',
  testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
  transform: {
    '^.+\\.(js|jsx|ts|tsx)$': ['babel-jest', { configFile: './babel.config.cjs' }],
  },
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|react-native-webview|react-native-safe-area-context)/)',
  ],
};
