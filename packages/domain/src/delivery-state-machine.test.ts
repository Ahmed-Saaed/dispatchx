import { describe, expect, it } from 'vitest';
import {
  CANCELLATION_REASON_CODES,
  DELIVERY_ACTIONS,
  DELIVERY_REASON_CODES,
  DELIVERY_STATUSES,
  EXCEPTION_REASON_CODES,
  FAILURE_REASON_CODES,
  MAX_REASON_NOTE_LENGTH,
  REASSIGN_REASON_CODES,
  TERMINAL_DELIVERY_STATUSES,
  TRANSITION_REJECTION_CATEGORIES,
  TRANSITION_REJECTION_CODES,
  evaluateDeliveryTransition,
  getAllowedActions,
  isTerminalStatus,
  isValidReasonCodeForAction,
  type DeliveryAction,
  type DeliveryStatus,
  type TransitionActor,
} from './index';

const DRIVER_A = '11111111-1111-4111-8111-111111111111';
const DRIVER_B = '22222222-2222-4222-8222-222222222222';

const DISPATCHER: TransitionActor = { role: 'dispatcher' };
const ASSIGNED_DRIVER: TransitionActor = { role: 'driver', driverProfileId: DRIVER_A };
const OTHER_DRIVER: TransitionActor = { role: 'driver', driverProfileId: DRIVER_B };
const MANAGER: TransitionActor = { role: 'operations_manager' };
const SYSTEM: TransitionActor = { role: 'system' };

describe('Delivery state machine (Spec 0003)', () => {
  describe('AC-1: exported constants and pure helpers', () => {
    it('exports all runtime tuple constants without duplicates', () => {
      expect(DELIVERY_ACTIONS).toEqual([
        'assign',
        'reassign',
        'unassign',
        'accept',
        'start_route',
        'arrive',
        'deliver',
        'fail',
        'report_exception',
        'requeue',
        'cancel',
      ]);
      expect(TERMINAL_DELIVERY_STATUSES).toEqual(['delivered', 'cancelled']);
      expect(TRANSITION_REJECTION_CATEGORIES).toEqual(['authorization', 'conflict', 'validation']);
      expect(new Set(DELIVERY_ACTIONS).size).toBe(DELIVERY_ACTIONS.length);
      expect(new Set(DELIVERY_REASON_CODES).size).toBe(DELIVERY_REASON_CODES.length);
      expect(new Set(TRANSITION_REJECTION_CODES).size).toBe(TRANSITION_REJECTION_CODES.length);

      // Every categorized reason code must appear in the deduplicated union.
      for (const code of [
        ...FAILURE_REASON_CODES,
        ...EXCEPTION_REASON_CODES,
        ...CANCELLATION_REASON_CODES,
        ...REASSIGN_REASON_CODES,
      ]) {
        expect(DELIVERY_REASON_CODES).toContain(code);
      }
    });

    it('identifies terminal statuses accurately across all nine DeliveryStatus values', () => {
      for (const status of DELIVERY_STATUSES) {
        expect(isTerminalStatus(status)).toBe(status === 'delivered' || status === 'cancelled');
      }
    });

    it('validates reason codes per action category', () => {
      expect(isValidReasonCodeForAction('fail', 'recipient_unavailable')).toBe(true);
      expect(isValidReasonCodeForAction('fail', 'customer_cancelled')).toBe(false);

      expect(isValidReasonCodeForAction('report_exception', 'traffic_delay')).toBe(true);
      expect(isValidReasonCodeForAction('report_exception', 'wrong_address')).toBe(false);

      expect(isValidReasonCodeForAction('cancel', 'duplicate_order')).toBe(true);
      expect(isValidReasonCodeForAction('cancel', 'closer_driver')).toBe(false);

      expect(isValidReasonCodeForAction('reassign', 'workload_rebalance')).toBe(true);
      expect(isValidReasonCodeForAction('unassign', 'driver_unavailable')).toBe(true);
      expect(isValidReasonCodeForAction('unassign', 'package_damaged')).toBe(false);

      // Actions without reason code categories always return false.
      const noReasonActions: DeliveryAction[] = [
        'assign',
        'accept',
        'start_route',
        'arrive',
        'deliver',
        'requeue',
      ];
      for (const action of noReasonActions) {
        expect(isValidReasonCodeForAction(action, 'other')).toBe(false);
      }
    });
  });

  describe('AC-2: strict driver happy path', () => {
    it('walks queued -> assign -> accept -> start_route -> arrive -> deliver cleanly', () => {
      const assigned = evaluateDeliveryTransition({
        delivery: { status: 'queued', assignedDriverId: null },
        actor: DISPATCHER,
        action: 'assign',
        targetDriverId: DRIVER_A,
      });
      expect(assigned).toEqual({
        ok: true,
        fromStatus: 'queued',
        toStatus: 'assigned',
        eventType: 'delivery.assign',
        previousAssignedDriverId: null,
        nextAssignedDriverId: DRIVER_A,
        reasonCode: null,
        reasonNote: null,
      });

      const accepted = evaluateDeliveryTransition({
        delivery: { status: 'assigned', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'accept',
      });
      expect(accepted).toMatchObject({
        ok: true,
        fromStatus: 'assigned',
        toStatus: 'accepted',
        eventType: 'delivery.accept',
        nextAssignedDriverId: DRIVER_A,
      });

      const enRoute = evaluateDeliveryTransition({
        delivery: { status: 'accepted', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'start_route',
      });
      expect(enRoute).toMatchObject({
        ok: true,
        fromStatus: 'accepted',
        toStatus: 'en_route',
        eventType: 'delivery.start_route',
      });

      const arrived = evaluateDeliveryTransition({
        delivery: { status: 'en_route', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'arrive',
      });
      expect(arrived).toMatchObject({
        ok: true,
        fromStatus: 'en_route',
        toStatus: 'arrived',
        eventType: 'delivery.arrive',
      });

      const delivered = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'deliver',
        hasProofOfDelivery: true,
      });
      expect(delivered).toMatchObject({
        ok: true,
        fromStatus: 'arrived',
        toStatus: 'delivered',
        eventType: 'delivery.deliver',
        previousAssignedDriverId: DRIVER_A,
        nextAssignedDriverId: DRIVER_A,
      });
    });

    it('rejects every skipped or backward driver progression step with INVALID_TRANSITION', () => {
      const illegalMoves: Array<{ status: DeliveryStatus; action: DeliveryAction }> = [
        { status: 'assigned', action: 'start_route' },
        { status: 'assigned', action: 'arrive' },
        { status: 'assigned', action: 'deliver' },
        { status: 'accepted', action: 'accept' },
        { status: 'accepted', action: 'arrive' },
        { status: 'accepted', action: 'deliver' },
        { status: 'en_route', action: 'accept' },
        { status: 'en_route', action: 'start_route' },
        { status: 'en_route', action: 'deliver' },
        { status: 'arrived', action: 'accept' },
        { status: 'arrived', action: 'start_route' },
        { status: 'arrived', action: 'arrive' },
      ];

      for (const { status, action } of illegalMoves) {
        const result = evaluateDeliveryTransition({
          delivery: { status, assignedDriverId: DRIVER_A },
          actor: ASSIGNED_DRIVER,
          action,
          hasProofOfDelivery: true,
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe('INVALID_TRANSITION');
          expect(result.category).toBe('conflict');
          expect(result.details.currentStatus).toBe(status);
          expect(result.details.action).toBe(action);
        }
      }
    });
  });

  describe('AC-3: dispatcher lifecycle, reassignment, and recovery paths', () => {
    it('allows reassign from active states to a different driver and resets status to assigned', () => {
      const activeStatuses: DeliveryStatus[] = ['assigned', 'accepted', 'en_route', 'arrived'];
      for (const status of activeStatuses) {
        const result = evaluateDeliveryTransition({
          delivery: { status, assignedDriverId: DRIVER_A },
          actor: DISPATCHER,
          action: 'reassign',
          targetDriverId: `  ${DRIVER_B}  `,
          reasonCode: 'workload_rebalance',
        });
        expect(result).toEqual({
          ok: true,
          fromStatus: status,
          toStatus: 'assigned',
          eventType: 'delivery.reassign',
          previousAssignedDriverId: DRIVER_A,
          nextAssignedDriverId: DRIVER_B,
          reasonCode: 'workload_rebalance',
          reasonNote: null,
        });
      }
    });

    it('rejects active reassign to the same trimmed driver with SAME_DRIVER_REASSIGNMENT', () => {
      const activeStatuses: DeliveryStatus[] = ['assigned', 'accepted', 'en_route', 'arrived'];
      for (const status of activeStatuses) {
        const result = evaluateDeliveryTransition({
          delivery: { status, assignedDriverId: DRIVER_A },
          actor: DISPATCHER,
          action: 'reassign',
          targetDriverId: ` ${DRIVER_A} `,
          reasonCode: 'driver_unavailable',
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe('SAME_DRIVER_REASSIGNMENT');
          expect(result.category).toBe('conflict');
        }
      }
    });

    it('allows reassigning back to the same driver when recovering from failed or exception', () => {
      for (const status of ['failed', 'exception'] as const) {
        const result = evaluateDeliveryTransition({
          delivery: { status, assignedDriverId: DRIVER_A },
          actor: DISPATCHER,
          action: 'reassign',
          targetDriverId: DRIVER_A,
          reasonCode: 'closer_driver',
        });
        expect(result).toMatchObject({
          ok: true,
          fromStatus: status,
          toStatus: 'assigned',
          nextAssignedDriverId: DRIVER_A,
        });
      }
    });

    it('clears assignedDriverId on unassign and requeue, and preserves it on cancel', () => {
      const unassigned = evaluateDeliveryTransition({
        delivery: { status: 'accepted', assignedDriverId: DRIVER_A },
        actor: DISPATCHER,
        action: 'unassign',
      });
      expect(unassigned).toMatchObject({
        ok: true,
        toStatus: 'queued',
        previousAssignedDriverId: DRIVER_A,
        nextAssignedDriverId: null,
      });

      for (const status of ['failed', 'exception'] as const) {
        const requeued = evaluateDeliveryTransition({
          delivery: { status, assignedDriverId: DRIVER_A },
          actor: DISPATCHER,
          action: 'requeue',
          reasonNote: '  Confirmed updated gate code with recipient  ',
        });
        expect(requeued).toEqual({
          ok: true,
          fromStatus: status,
          toStatus: 'queued',
          eventType: 'delivery.requeue',
          previousAssignedDriverId: DRIVER_A,
          nextAssignedDriverId: null,
          reasonCode: null,
          reasonNote: 'Confirmed updated gate code with recipient',
        });
      }

      const nonTerminalStatuses = DELIVERY_STATUSES.filter((s) => !isTerminalStatus(s));
      for (const status of nonTerminalStatuses) {
        const assignedDriverId = status === 'queued' ? null : DRIVER_A;
        const cancelled = evaluateDeliveryTransition({
          delivery: { status, assignedDriverId },
          actor: DISPATCHER,
          action: 'cancel',
          reasonCode: 'customer_cancelled',
        });
        expect(cancelled).toMatchObject({
          ok: true,
          fromStatus: status,
          toStatus: 'cancelled',
          eventType: 'delivery.cancel',
          previousAssignedDriverId: assignedDriverId,
          nextAssignedDriverId: assignedDriverId,
        });
      }
    });
  });

  describe('AC-4: terminal lock and fail / exception permissions', () => {
    it('blocks every action from delivered and cancelled with TERMINAL_STATE for authorized owners', () => {
      for (const terminalStatus of TERMINAL_DELIVERY_STATUSES) {
        for (const action of DELIVERY_ACTIONS) {
          // Pick an actor whose role is allowed to attempt this action.
          const actor = ['accept', 'start_route', 'arrive', 'deliver'].includes(action)
            ? ASSIGNED_DRIVER
            : DISPATCHER;

          const result = evaluateDeliveryTransition({
            delivery: { status: terminalStatus, assignedDriverId: DRIVER_A },
            actor,
            action,
            targetDriverId: DRIVER_B,
            reasonCode: 'other',
            reasonNote: 'Attempting move from terminal state',
            hasProofOfDelivery: true,
          });

          expect(result.ok).toBe(false);
          if (!result.ok) {
            expect(result.code).toBe('TERMINAL_STATE');
            expect(result.category).toBe('conflict');
            expect(result.details.currentStatus).toBe(terminalStatus);
          }
        }
      }
    });

    it('allows both driver and dispatcher to fail or report_exception on active states, and dispatcher on queued', () => {
      const activeStatuses: DeliveryStatus[] = ['assigned', 'accepted', 'en_route', 'arrived'];
      for (const status of activeStatuses) {
        expect(
          evaluateDeliveryTransition({
            delivery: { status, assignedDriverId: DRIVER_A },
            actor: ASSIGNED_DRIVER,
            action: 'fail',
            reasonCode: 'recipient_unavailable',
          }).ok,
        ).toBe(true);

        expect(
          evaluateDeliveryTransition({
            delivery: { status, assignedDriverId: DRIVER_A },
            actor: DISPATCHER,
            action: 'fail',
            reasonCode: 'wrong_address',
          }).ok,
        ).toBe(true);

        expect(
          evaluateDeliveryTransition({
            delivery: { status, assignedDriverId: DRIVER_A },
            actor: ASSIGNED_DRIVER,
            action: 'report_exception',
            reasonCode: 'traffic_delay',
          }).ok,
        ).toBe(true);
      }

      // Dispatcher can flag exception on queued delivery; driver cannot.
      expect(
        evaluateDeliveryTransition({
          delivery: { status: 'queued', assignedDriverId: null },
          actor: DISPATCHER,
          action: 'report_exception',
          reasonCode: 'package_issue',
        }).ok,
      ).toBe(true);

      // Driver cannot trigger recovery actions.
      for (const action of ['requeue', 'reassign', 'cancel'] as const) {
        const result = evaluateDeliveryTransition({
          delivery: { status: 'failed', assignedDriverId: DRIVER_A },
          actor: ASSIGNED_DRIVER,
          action,
          targetDriverId: DRIVER_B,
          reasonCode: 'other',
          reasonNote: 'Driver attempting recovery',
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe('FORBIDDEN_ROLE');
          expect(result.category).toBe('authorization');
        }
      }
    });
  });

  describe('AC-5: role, ownership, and deterministic evaluation precedence', () => {
    it('rejects operations_manager and system on every action and status with FORBIDDEN_ROLE', () => {
      for (const actor of [MANAGER, SYSTEM]) {
        for (const status of DELIVERY_STATUSES) {
          for (const action of DELIVERY_ACTIONS) {
            const result = evaluateDeliveryTransition({
              delivery: { status, assignedDriverId: DRIVER_A },
              actor,
              action,
              targetDriverId: DRIVER_B,
              reasonCode: 'other',
              reasonNote: 'Should never pass',
              hasProofOfDelivery: true,
            });
            expect(result.ok).toBe(false);
            if (!result.ok) {
              expect(result.code).toBe('FORBIDDEN_ROLE');
              expect(result.category).toBe('authorization');
            }
          }
        }
      }
    });

    it('checks ownership before terminal state so unrelated drivers cannot probe terminal deliveries', () => {
      // Unrelated driver on cancelled delivery -> NOT_ASSIGNED_DRIVER (never leaks cancelled status).
      const unrelatedOnCancelled = evaluateDeliveryTransition({
        delivery: { status: 'cancelled', assignedDriverId: DRIVER_A },
        actor: OTHER_DRIVER,
        action: 'arrive',
      });
      expect(unrelatedOnCancelled.ok).toBe(false);
      if (!unrelatedOnCancelled.ok) {
        expect(unrelatedOnCancelled.code).toBe('NOT_ASSIGNED_DRIVER');
        expect(unrelatedOnCancelled.category).toBe('authorization');
      }

      // Driver with blank driverProfileId -> NOT_ASSIGNED_DRIVER.
      const blankDriverId = evaluateDeliveryTransition({
        delivery: { status: 'assigned', assignedDriverId: DRIVER_A },
        actor: { role: 'driver', driverProfileId: '   ' },
        action: 'accept',
      });
      expect(blankDriverId.ok).toBe(false);
      if (!blankDriverId.ok) {
        expect(blankDriverId.code).toBe('NOT_ASSIGNED_DRIVER');
      }

      // Assigned driver sending late offline arrive after dispatcher cancel -> TERMINAL_STATE.
      const assignedOnCancelled = evaluateDeliveryTransition({
        delivery: { status: 'cancelled', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'arrive',
      });
      expect(assignedOnCancelled.ok).toBe(false);
      if (!assignedOnCancelled.ok) {
        expect(assignedOnCancelled.code).toBe('TERMINAL_STATE');
        expect(assignedOnCancelled.category).toBe('conflict');
      }
    });
  });

  describe('AC-6: action guards, input normalization, and fail closed proof policy', () => {
    it('enforces non empty targetDriverId on assign and reassign', () => {
      const blankAssign = evaluateDeliveryTransition({
        delivery: { status: 'queued', assignedDriverId: null },
        actor: DISPATCHER,
        action: 'assign',
        targetDriverId: '   ',
      });
      expect(blankAssign.ok).toBe(false);
      if (!blankAssign.ok) {
        expect(blankAssign.code).toBe('TARGET_DRIVER_REQUIRED');
        expect(blankAssign.category).toBe('validation');
      }
    });

    it('enforces reasonCode presence, category matching, other note requirement, and 500 char cap', () => {
      const missingReason = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'fail',
      });
      expect(missingReason.ok).toBe(false);
      if (!missingReason.ok) {
        expect(missingReason.code).toBe('REASON_REQUIRED');
        expect(missingReason.category).toBe('validation');
      }

      const wrongCategory = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'fail',
        reasonCode: 'customer_cancelled',
      });
      expect(wrongCategory.ok).toBe(false);
      if (!wrongCategory.ok) {
        expect(wrongCategory.code).toBe('INVALID_REASON_CODE');
      }

      const otherWithoutNote = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: DISPATCHER,
        action: 'cancel',
        reasonCode: 'other',
        reasonNote: '   ',
      });
      expect(otherWithoutNote.ok).toBe(false);
      if (!otherWithoutNote.ok) {
        expect(otherWithoutNote.code).toBe('REASON_NOTE_REQUIRED');
      }

      const tooLongNote = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: DISPATCHER,
        action: 'cancel',
        reasonCode: 'other',
        reasonNote: 'a'.repeat(MAX_REASON_NOTE_LENGTH + 1),
      });
      expect(tooLongNote.ok).toBe(false);
      if (!tooLongNote.ok) {
        expect(tooLongNote.code).toBe('REASON_NOTE_TOO_LONG');
        expect(tooLongNote.details.maxLength).toBe(MAX_REASON_NOTE_LENGTH);
      }
    });

    it('ignores unused fields cleanly on actions that do not accept them', () => {
      const accepted = evaluateDeliveryTransition({
        delivery: { status: 'assigned', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'accept',
        targetDriverId: DRIVER_B,
        reasonCode: 'other',
        reasonNote: 'Ignored note',
      });
      expect(accepted).toEqual({
        ok: true,
        fromStatus: 'assigned',
        toStatus: 'accepted',
        eventType: 'delivery.accept',
        previousAssignedDriverId: DRIVER_A,
        nextAssignedDriverId: DRIVER_A,
        reasonCode: null,
        reasonNote: null,
      });
    });

    it('fails closed on deliver when policy is omitted and allows explicit Slice 1 opt out', () => {
      // Omitted policy defaults to requireProof: true.
      const defaultDeliver = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'deliver',
      });
      expect(defaultDeliver.ok).toBe(false);
      if (!defaultDeliver.ok) {
        expect(defaultDeliver.code).toBe('PROOF_REQUIRED');
        expect(defaultDeliver.category).toBe('conflict');
      }

      // Explicit Slice 1 opt out succeeds without proof.
      const slice1Deliver = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'deliver',
        policy: { requireProof: false },
      });
      expect(slice1Deliver.ok).toBe(true);

      // Explicit requireProof: true rejects false and accepts true.
      const explicitMissingProof = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'deliver',
        hasProofOfDelivery: false,
        policy: { requireProof: true },
      });
      expect(explicitMissingProof.ok).toBe(false);
      if (!explicitMissingProof.ok) {
        expect(explicitMissingProof.code).toBe('PROOF_REQUIRED');
      }

      const explicitWithProof = evaluateDeliveryTransition({
        delivery: { status: 'arrived', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'deliver',
        hasProofOfDelivery: true,
        policy: { requireProof: true },
      });
      expect(explicitWithProof.ok).toBe(true);
    });

    it('handles Arabic Unicode reasonNote trimming, exact 500 char boundary, and optional unassign reasons', () => {
      // Exact 500 character Arabic note with padding trims cleanly and succeeds.
      const arabicExact = 'م'.repeat(MAX_REASON_NOTE_LENGTH);
      const exactResult = evaluateDeliveryTransition({
        delivery: { status: 'en_route', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'report_exception',
        reasonCode: 'other',
        reasonNote: `  ${arabicExact}  `,
      });
      expect(exactResult.ok).toBe(true);
      if (exactResult.ok) {
        expect(exactResult.reasonNote).toBe(arabicExact);
      }

      // 501 character Arabic note fails with REASON_NOTE_TOO_LONG.
      const arabicTooLong = evaluateDeliveryTransition({
        delivery: { status: 'en_route', assignedDriverId: DRIVER_A },
        actor: ASSIGNED_DRIVER,
        action: 'report_exception',
        reasonCode: 'other',
        reasonNote: 'م'.repeat(MAX_REASON_NOTE_LENGTH + 1),
      });
      expect(arabicTooLong.ok).toBe(false);
      if (!arabicTooLong.ok) {
        expect(arabicTooLong.code).toBe('REASON_NOTE_TOO_LONG');
      }

      // Blank note on non 'other' reason normalizes to null.
      const blankNote = evaluateDeliveryTransition({
        delivery: { status: 'assigned', assignedDriverId: DRIVER_A },
        actor: DISPATCHER,
        action: 'unassign',
        reasonCode: 'driver_unavailable',
        reasonNote: '    ',
      });
      expect(blankNote).toMatchObject({
        ok: true,
        reasonCode: 'driver_unavailable',
        reasonNote: null,
      });

      // Invalid category on optional unassign reason is still rejected.
      const badUnassignReason = evaluateDeliveryTransition({
        delivery: { status: 'assigned', assignedDriverId: DRIVER_A },
        actor: DISPATCHER,
        action: 'unassign',
        reasonCode: 'wrong_address',
      });
      expect(badUnassignReason.ok).toBe(false);
      if (!badUnassignReason.ok) {
        expect(badUnassignReason.code).toBe('INVALID_REASON_CODE');
      }
    });

    it('supports queued -> report_exception -> requeue -> assign recovery without a prior driver', () => {
      const flagged = evaluateDeliveryTransition({
        delivery: { status: 'queued', assignedDriverId: null },
        actor: DISPATCHER,
        action: 'report_exception',
        reasonCode: 'package_issue',
      });
      expect(flagged).toMatchObject({
        ok: true,
        toStatus: 'exception',
        nextAssignedDriverId: null,
      });

      const requeued = evaluateDeliveryTransition({
        delivery: { status: 'exception', assignedDriverId: null },
        actor: DISPATCHER,
        action: 'requeue',
        reasonNote: 'Repacked at hub',
      });
      expect(requeued).toMatchObject({ ok: true, toStatus: 'queued', nextAssignedDriverId: null });

      const assigned = evaluateDeliveryTransition({
        delivery: { status: 'queued', assignedDriverId: null },
        actor: DISPATCHER,
        action: 'assign',
        targetDriverId: DRIVER_A,
      });
      expect(assigned).toMatchObject({
        ok: true,
        toStatus: 'assigned',
        nextAssignedDriverId: DRIVER_A,
      });
    });
  });

  describe('Security: tampered roles and zero identifier leakage in rejection details', () => {
    it('rejects tampered runtime role strings with FORBIDDEN_ROLE without throwing', () => {
      for (const badRole of ['admin', '', 'DRIVER'] as unknown as Array<TransitionActor['role']>) {
        const result = evaluateDeliveryTransition({
          delivery: { status: 'queued', assignedDriverId: null },
          actor: { role: badRole },
          action: 'assign',
          targetDriverId: DRIVER_A,
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe('FORBIDDEN_ROLE');
          expect(result.category).toBe('authorization');
        }
      }
    });

    it('never leaks driverProfileId or assignedDriverId values inside rejection details', () => {
      const ownershipReject = evaluateDeliveryTransition({
        delivery: { status: 'assigned', assignedDriverId: DRIVER_A },
        actor: OTHER_DRIVER,
        action: 'accept',
      });
      expect(ownershipReject.ok).toBe(false);
      if (!ownershipReject.ok) {
        const serialized = JSON.stringify(ownershipReject.details);
        expect(serialized).not.toContain(DRIVER_A);
        expect(serialized).not.toContain(DRIVER_B);
      }

      const sameDriverReject = evaluateDeliveryTransition({
        delivery: { status: 'assigned', assignedDriverId: DRIVER_A },
        actor: DISPATCHER,
        action: 'reassign',
        targetDriverId: DRIVER_A,
        reasonCode: 'closer_driver',
      });
      expect(sameDriverReject.ok).toBe(false);
      if (!sameDriverReject.ok) {
        expect(JSON.stringify(sameDriverReject.details)).not.toContain(DRIVER_A);
      }
    });
  });

  describe('AC-8: getAllowedActions matrix alignment', () => {
    it('matches steps 1 through 4 of evaluateDeliveryTransition across all statuses and actors', () => {
      const actors: TransitionActor[] = [
        DISPATCHER,
        ASSIGNED_DRIVER,
        OTHER_DRIVER,
        MANAGER,
        SYSTEM,
      ];
      const step1To4Rejections = new Set([
        'FORBIDDEN_ROLE',
        'NOT_ASSIGNED_DRIVER',
        'TERMINAL_STATE',
        'INVALID_TRANSITION',
      ]);

      for (const status of DELIVERY_STATUSES) {
        // Test both unassigned (queued) and assigned delivery snapshots.
        const assignedDriverId = status === 'queued' ? null : DRIVER_A;
        const delivery = { status, assignedDriverId };

        for (const actor of actors) {
          const allowed = getAllowedActions({ delivery, actor });

          // Canonical order check.
          const expectedOrdered = DELIVERY_ACTIONS.filter((a) => allowed.includes(a));
          expect(allowed).toEqual(expectedOrdered);

          // Driver must never see `report_exception` on a malformed queued row with an assigned driver.
          if (actor.role === 'driver' && status === 'queued') {
            expect(
              getAllowedActions({
                delivery: { status: 'queued', assignedDriverId: DRIVER_A },
                actor: ASSIGNED_DRIVER,
              }),
            ).toEqual([]);
          }

          for (const action of DELIVERY_ACTIONS) {
            const evalResult = evaluateDeliveryTransition({ delivery, actor, action });
            if (allowed.includes(action)) {
              if (!evalResult.ok) {
                expect(step1To4Rejections.has(evalResult.code)).toBe(false);
              }
            } else {
              expect(evalResult.ok).toBe(false);
              if (!evalResult.ok) {
                expect(step1To4Rejections.has(evalResult.code)).toBe(true);
              }
            }
          }
        }
      }
    });
  });
});
