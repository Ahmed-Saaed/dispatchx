import { z } from 'zod';

/**
 * Why: Every API response and error shape is defined once with Zod v3 in @dispatchx/contracts.
 * NestJS validates and documents endpoints from these schemas, and RTK Query on web and mobile
 * imports the inferred types directly so client and server contracts cannot drift (Spec 0001).
 */

export const ApiErrorEnvelopeSchema = z.object({
  code: z.string(),
  message: z.string(),
  /** Why: Ties client error reports back to server logs without exposing stack traces. */
  requestId: z.string(),
  details: z.unknown().optional(),
});

export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.literal('dispatchx-api'),
  database: z.enum(['connected', 'not_configured', 'unreachable']),
  /** Why: All operational timestamps are stored and returned in UTC, never device local time. */
  serverTimeUtc: z.string().datetime(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export * from './command-envelope';
export * from './delivery-transition';
