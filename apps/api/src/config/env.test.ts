// Why: getEnv caches its parsed result per module load, so each test isolates module state.
describe('getEnv', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('applies safe development defaults and normalizes blank DATABASE_URL to undefined', async () => {
    // Arrange
    delete process.env.PORT;
    process.env.NODE_ENV = 'development';
    process.env.DATABASE_URL = '   ';

    // Act
    const { getEnv } = await import('./env');
    const env = getEnv();

    // Assert
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it('fails loudly when PORT is outside valid TCP port bounds', async () => {
    // Arrange
    process.env.PORT = '99999';

    // Act
    const { getEnv } = await import('./env');

    // Assert
    expect(() => getEnv()).toThrow('Invalid environment configuration');
  });
});
