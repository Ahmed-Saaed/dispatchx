import { describe, expect, it } from 'vitest';
import { ApiErrorEnvelopeSchema, CommandEnvelopeSchema, HealthResponseSchema } from './index';

describe('@dispatchx/contracts schemas', () => {
  describe('HealthResponseSchema', () => {
    it('accepts a valid health response with a UTC ISO timestamp', () => {
      // Arrange
      const payload = {
        status: 'ok',
        service: 'dispatchx-api',
        database: 'connected',
        serverTimeUtc: '2026-12-19T21:00:00.000Z',
      };

      // Act
      const parsed = HealthResponseSchema.parse(payload);

      // Assert
      expect(parsed).toEqual(payload);
    });

    it('rejects non UTC or malformed timestamps', () => {
      // Arrange
      const payload = {
        status: 'ok',
        service: 'dispatchx-api',
        database: 'connected',
        serverTimeUtc: 'not-a-timestamp',
      };

      // Act & Assert
      expect(() => HealthResponseSchema.parse(payload)).toThrow();
    });
  });

  describe('ApiErrorEnvelopeSchema', () => {
    it('accepts a standard error envelope with requestId', () => {
      // Arrange
      const payload = {
        code: 'HTTP_404',
        message: 'Route not found',
        requestId: 'req-123',
      };

      // Act & Assert
      expect(ApiErrorEnvelopeSchema.parse(payload)).toEqual(payload);
    });

    it('rejects an error envelope missing requestId', () => {
      // Arrange
      const payload = {
        code: 'HTTP_500',
        message: 'Unexpected failure',
      };

      // Act & Assert
      expect(() => ApiErrorEnvelopeSchema.parse(payload)).toThrow();
    });
  });

  describe('CommandEnvelopeSchema', () => {
    it('accepts a valid UUID commandId and non negative expectedVersion', () => {
      // Arrange
      const payload = {
        commandId: '550e8400-e29b-41d4-a716-446655440000',
        expectedVersion: 0,
        clientOccurredAtUtc: '2026-12-19T21:00:00.000Z',
      };

      // Act & Assert
      expect(CommandEnvelopeSchema.parse(payload)).toEqual(payload);
    });

    it('rejects non UUID commandId and negative expectedVersion', () => {
      // Arrange & Act & Assert
      expect(() =>
        CommandEnvelopeSchema.parse({
          commandId: 'not-a-uuid',
        }),
      ).toThrow();

      expect(() =>
        CommandEnvelopeSchema.parse({
          commandId: '550e8400-e29b-41d4-a716-446655440000',
          expectedVersion: -1,
        }),
      ).toThrow();
    });
  });
});
