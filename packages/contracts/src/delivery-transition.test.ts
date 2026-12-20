import {
  DELIVERY_ACTIONS,
  DELIVERY_REASON_CODES,
  DELIVERY_STATUSES,
  MAX_REASON_NOTE_LENGTH,
  TRANSITION_REJECTION_CATEGORIES,
  TRANSITION_REJECTION_CODES,
} from '@dispatchx/domain';
import { describe, expect, it } from 'vitest';
import {
  DeliveryActionSchema,
  DeliveryReasonCodeSchema,
  DeliveryStatusSchema,
  DeliveryTransitionCommandSchema,
  TransitionRejectionCategorySchema,
  TransitionRejectionCodeSchema,
} from './index';

describe('@dispatchx/contracts delivery transition schemas (Spec 0003)', () => {
  it('AC-7: aligns all enum schemas with @dispatchx/domain constants', () => {
    for (const status of DELIVERY_STATUSES) {
      expect(DeliveryStatusSchema.parse(status)).toBe(status);
    }
    for (const action of DELIVERY_ACTIONS) {
      expect(DeliveryActionSchema.parse(action)).toBe(action);
    }
    for (const reason of DELIVERY_REASON_CODES) {
      expect(DeliveryReasonCodeSchema.parse(reason)).toBe(reason);
    }
    for (const code of TRANSITION_REJECTION_CODES) {
      expect(TransitionRejectionCodeSchema.parse(code)).toBe(code);
    }
    for (const category of TRANSITION_REJECTION_CATEGORIES) {
      expect(TransitionRejectionCategorySchema.parse(category)).toBe(category);
    }

    expect(() => DeliveryActionSchema.parse('teleport')).toThrow();
    expect(() => DeliveryReasonCodeSchema.parse('unknown_reason')).toThrow();
    expect(() => TransitionRejectionCategorySchema.parse('warning')).toThrow();
  });

  it('AC-7: validates flat DeliveryTransitionCommandSchema and trims reasonNote', () => {
    const valid = DeliveryTransitionCommandSchema.parse({
      commandId: '550e8400-e29b-41d4-a716-446655440000',
      expectedVersion: 2,
      action: 'reassign',
      targetDriverId: '11111111-1111-4111-8111-111111111111',
      reasonCode: 'workload_rebalance',
      reasonNote: '  Moving to closer courier  ',
    });

    expect(valid.reasonNote).toBe('Moving to closer courier');

    // Allows null/omitted action specific fields so evaluateDeliveryTransition returns machine readable codes.
    const minimal = DeliveryTransitionCommandSchema.parse({
      commandId: '550e8400-e29b-41d4-a716-446655440000',
      action: 'fail',
      targetDriverId: null,
      reasonCode: null,
      reasonNote: null,
    });
    expect(minimal.action).toBe('fail');
  });

  it('AC-7: rejects malformed UUID targetDriverId and oversized trimmed reasonNote', () => {
    expect(() =>
      DeliveryTransitionCommandSchema.parse({
        commandId: '550e8400-e29b-41d4-a716-446655440000',
        action: 'assign',
        targetDriverId: 'not-a-uuid',
      }),
    ).toThrow();

    expect(() =>
      DeliveryTransitionCommandSchema.parse({
        commandId: '550e8400-e29b-41d4-a716-446655440000',
        action: 'cancel',
        reasonCode: 'other',
        reasonNote: 'x'.repeat(MAX_REASON_NOTE_LENGTH + 1),
      }),
    ).toThrow();

    // Whitespace padded string that trims to exactly MAX_REASON_NOTE_LENGTH is accepted.
    const paddedValid = DeliveryTransitionCommandSchema.parse({
      commandId: '550e8400-e29b-41d4-a716-446655440000',
      action: 'cancel',
      reasonCode: 'other',
      reasonNote: `   ${'x'.repeat(MAX_REASON_NOTE_LENGTH)}   `,
    });
    expect(paddedValid.reasonNote?.length).toBe(MAX_REASON_NOTE_LENGTH);
  });

  it('AC-7: deduplicates other in DeliveryReasonCodeSchema and enforces CommandEnvelope constraints and Arabic note trimming', () => {
    const otherCount = DeliveryReasonCodeSchema.options.filter((v) => v === 'other').length;
    expect(otherCount).toBe(1);

    const arabicParsed = DeliveryTransitionCommandSchema.parse({
      commandId: '550e8400-e29b-41d4-a716-446655440000',
      expectedVersion: 0,
      action: 'fail',
      reasonCode: 'other',
      reasonNote: '   العميل غير متواجد في العنوان   ',
    });
    expect(arabicParsed.reasonNote).toBe('العميل غير متواجد في العنوان');

    expect(() =>
      DeliveryTransitionCommandSchema.parse({
        commandId: 'not-a-uuid',
        action: 'accept',
      }),
    ).toThrow();

    expect(() =>
      DeliveryTransitionCommandSchema.parse({
        commandId: '550e8400-e29b-41d4-a716-446655440000',
        expectedVersion: -1,
        action: 'accept',
      }),
    ).toThrow();
  });
});
