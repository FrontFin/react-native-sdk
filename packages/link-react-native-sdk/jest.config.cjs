module.exports = {
  preset: '@react-native/jest-preset',
  testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
  transform: {
    '^.+\\.(js|jsx|ts|tsx)$': ['babel-jest', { configFile: './babel.config.cjs' }],
  },
  // The preset's default only matches a flat node_modules; with pnpm the React
  // Native packages live under node_modules/.pnpm/<name@version>/node_modules/.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm/[^/]+/node_modules/)?(react-native|@react-native|@react-native-community|react-native-webview|react-native-safe-area-context)/)',
  ],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.test.{ts,tsx}',
    '!src/__mocks__/**',
    '!src/index.ts',
    '!src/version.ts',
  ],
  coverageReporters: ['text', 'text-summary', 'lcov'],
  // Baseline floor from the solution design (§2.9); ratchet up over time.
  coverageThreshold: {
    global: { lines: 90, functions: 90, statements: 90, branches: 80 },
  },
};
