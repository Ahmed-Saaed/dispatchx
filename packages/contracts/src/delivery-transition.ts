import {
  DELIVERY_ACTIONS,
  DELIVERY_REASON_CODES,
  DELIVERY_STATUSES,
  MAX_REASON_NOTE_LENGTH,
  TRANSITION_REJECTION_CATEGORIES,
  TRANSITION_REJECTION_CODES,
} from '@dispatchx/domain';
import { z } from 'zod';
import { CommandEnvelopeSchema } from './command-envelope';

/**
 * Why: Deriving every Zod enum directly from @dispatchx/domain tuple constants guarantees
 * REST request validation, OpenAPI docs, and domain transition rules can never drift (Spec 0003).
 */
export const DeliveryStatusSchema = z.enum(DELIVERY_STATUSES);

export const DeliveryActionSchema = z.enum(DELIVERY_ACTIONS);

/**
 * Why: Uses the deduplicated DELIVERY_REASON_CODES tuple (`'other'` listed once) so Zod
 * produces a clean single enum rather than a nested union in JSON Schema / OpenAPI.
 */
export const DeliveryReasonCodeSchema = z.enum(DELIVERY_REASON_CODES);

export const TransitionRejectionCodeSchema = z.enum(TRANSITION_REJECTION_CODES);

export const TransitionRejectionCategorySchema = z.enum(TRANSITION_REJECTION_CATEGORIES);

/**
 * Why: Flat extension of CommandEnvelopeSchema without `.superRefine` so syntactic validation
 * (UUIDs, known enums, max note length) happens at the HTTP boundary while action specific
 * business rules stay in `evaluateDeliveryTransition` and return machine readable rejection codes.
 */
export const DeliveryTransitionCommandSchema = CommandEnvelopeSchema.extend({
  action: DeliveryActionSchema,
  targetDriverId: z.string().uuid().nullable().optional(),
  reasonCode: DeliveryReasonCodeSchema.nullable().optional(),
  reasonNote: z.string().trim().max(MAX_REASON_NOTE_LENGTH).nullable().optional(),
});

export type DeliveryTransitionCommand = z.infer<typeof DeliveryTransitionCommandSchema>;
