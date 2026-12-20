import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ApiErrorEnvelopeSchema, HealthResponseSchema } from '@dispatchx/contracts';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Why: Verifies the NestJS HTTP boundary end to end (global /v1 prefix, X-Request-Id
 * correlation middleware, Zod contract response, and normalized ApiErrorEnvelope filter)
 * while mocking only the external database boundary.
 */
describe('Health & API boundary (integration)', () => {
  let app: INestApplication;
  const mockCheckConnection = jest.fn<
    Promise<'connected' | 'not_configured' | 'unreachable'>,
    []
  >();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ checkConnection: mockCheckConnection })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    mockCheckConnection.mockReset();
  });

  it('returns 200 with ok status, UTC timestamp, and generated x-request-id when DB is connected', async () => {
    // Arrange
    mockCheckConnection.mockResolvedValue('connected');

    // Act
    const res = await request(app.getHttpServer()).get('/v1/health');

    // Assert
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    const body = HealthResponseSchema.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.database).toBe('connected');
  });

  it('echoes caller supplied x-request-id header', async () => {
    // Arrange
    mockCheckConnection.mockResolvedValue('not_configured');

    // Act
    const res = await request(app.getHttpServer())
      .get('/v1/health')
      .set('x-request-id', 'trace-abc-123');

    // Assert
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('trace-abc-123');
  });

  it('reports degraded status when the database is unreachable', async () => {
    // Arrange
    mockCheckConnection.mockResolvedValue('unreachable');

    // Act
    const res = await request(app.getHttpServer()).get('/v1/health');

    // Assert
    expect(res.status).toBe(200);
    const body = HealthResponseSchema.parse(res.body);
    expect(body.status).toBe('degraded');
    expect(body.database).toBe('unreachable');
  });

  it('normalizes unknown routes into ApiErrorEnvelope with requestId and no stack trace', async () => {
    // Arrange & Act
    const res = await request(app.getHttpServer())
      .get('/v1/does-not-exist')
      .set('x-request-id', 'trace-404');

    // Assert
    expect(res.status).toBe(404);
    const body = ApiErrorEnvelopeSchema.parse(res.body);
    expect(body.code).toBe('HTTP_404');
    expect(body.requestId).toBe('trace-404');
    expect(JSON.stringify(res.body)).not.toContain('Error:');
  });
});
