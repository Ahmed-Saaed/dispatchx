/** @type {import('jest').Config} */
// Why: Default Jest config skips live PostgreSQL integration tests under src/prisma so
// `pnpm test` runs cleanly in CI without requiring Neon database credentials, while still
// running HTTP boundary tests (like health.integration.test.ts) that mock PrismaService.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  testPathIgnorePatterns: ['src[/\\\\]prisma[/\\\\].*\\.integration\\.test\\.ts$'],
  moduleFileExtensions: ['ts', 'js', 'json'],
};
