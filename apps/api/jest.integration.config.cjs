/** @type {import('jest').Config} */
// Why: Dedicated Jest config for live PostgreSQL integration tests against a Neon branch,
// invoked explicitly via `pnpm --filter @dispatchx/api test:integration`.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src/prisma'],
  testMatch: ['**/*.integration.test.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  testTimeout: 30000,
};
