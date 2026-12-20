import { z } from 'zod';

/**
 * Why: Critical state changing commands carry a client generated UUID for server idempotency
 * and an optional expectedVersion for optimistic concurrency checks (Spec 0002).
 * Extracted to its own module so command schemas can extend it without circular imports.
 */
export const CommandEnvelopeSchema = z.object({
  commandId: z.string().uuid(),
  expectedVersion: z.number().int().nonnegative().optional(),
  clientOccurredAtUtc: z.string().datetime().optional(),
});

export type CommandEnvelope = z.infer<typeof CommandEnvelopeSchema>;
