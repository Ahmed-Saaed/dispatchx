/**
 * Why: DispatchX models delivery status changes as one pure, zero dependency TypeScript
 * state machine in @dispatchx/domain so apps/api (server authority), apps/web (dispatcher
 * board), and apps/mobile (driver app and offline outbox) enforce identical transition rules
 * without framework lock in or client/server drift (Spec 0003).
 */

import type { DeliveryStatus, UserRole } from './index';

/**
 * Why: Terminal statuses never reopen. Keeping them in one exported tuple guarantees
 * both runtime checks and downstream tests share the exact terminal boundary.
 */
export const TERMINAL_DELIVERY_STATUSES = ['delivered', 'cancelled'] as const;

export type TerminalDeliveryStatus = (typeof TERMINAL_DELIVERY_STATUSES)[number];

/**
 * Why: Active statuses represent deliveries currently held by a driver before completion
 * or failure. Reassignment, unassignment, and driver field exceptions apply here.
 */
const ACTIVE_ASSIGNED_STATUSES: readonly DeliveryStatus[] = [
  'assigned',
  'accepted',
  'en_route',
  'arrived',
];

/**
 * Why: Named operational actions map 1 to 1 to DeliveryEvent.eventType as `delivery.<action>`.
 * Explicit verbs distinguish transitions that share a status pair (such as `unassign` vs
 * `requeue` both targeting `queued`, or `reassign` resetting `assigned` to a new driver).
 */
export const DELIVERY_ACTIONS = [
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
] as const;

export type DeliveryAction = (typeof DELIVERY_ACTIONS)[number];

export type DeliveryTransitionEventType = `delivery.${DeliveryAction}`;

/**
 * Why: Categorized reason codes support bilingual English and Arabic localization from
 * day one and clean Slice 14 analytics without parsing free text strings.
 */
export const FAILURE_REASON_CODES = [
  'recipient_unavailable',
  'wrong_address',
  'recipient_refused',
  'access_restricted',
  'package_damaged',
  'other',
] as const;

export type FailureReasonCode = (typeof FAILURE_REASON_CODES)[number];

export const EXCEPTION_REASON_CODES = [
  'vehicle_issue',
  'traffic_delay',
  'weather_delay',
  'package_issue',
  'customer_request',
  'other',
] as const;

export type ExceptionReasonCode = (typeof EXCEPTION_REASON_CODES)[number];

export const CANCELLATION_REASON_CODES = [
  'customer_cancelled',
  'duplicate_order',
  'out_of_service_area',
  'unable_to_fulfill',
  'other',
] as const;

export type CancellationReasonCode = (typeof CANCELLATION_REASON_CODES)[number];

export const REASSIGN_REASON_CODES = [
  'driver_unavailable',
  'workload_rebalance',
  'vehicle_breakdown',
  'closer_driver',
  'other',
] as const;

export type ReassignReasonCode = (typeof REASSIGN_REASON_CODES)[number];

/**
 * Why: Deduplicated flat tuple of all reason codes (`'other'` appears once) so
 * @dispatchx/contracts can build a single clean Zod `z.enum(...)` and OpenAPI schema.
 */
export const DELIVERY_REASON_CODES = [
  'recipient_unavailable',
  'wrong_address',
  'recipient_refused',
  'access_restricted',
  'package_damaged',
  'vehicle_issue',
  'traffic_delay',
  'weather_delay',
  'package_issue',
  'customer_request',
  'customer_cancelled',
  'duplicate_order',
  'out_of_service_area',
  'unable_to_fulfill',
  'driver_unavailable',
  'workload_rebalance',
  'vehicle_breakdown',
  'closer_driver',
  'other',
] as const;

export type DeliveryReasonCode = (typeof DELIVERY_REASON_CODES)[number];

/**
 * Why: Machine readable rejection codes allow apps/api to return localized error envelopes
 * and let the Slice 9 mobile offline outbox separate permanent conflicts from retryable work.
 */
export const TRANSITION_REJECTION_CODES = [
  'FORBIDDEN_ROLE',
  'NOT_ASSIGNED_DRIVER',
  'TERMINAL_STATE',
  'INVALID_TRANSITION',
  'TARGET_DRIVER_REQUIRED',
  'SAME_DRIVER_REASSIGNMENT',
  'REASON_REQUIRED',
  'INVALID_REASON_CODE',
  'REASON_NOTE_REQUIRED',
  'REASON_NOTE_TOO_LONG',
  'PROOF_REQUIRED',
] as const;

export type TransitionRejectionCode = (typeof TRANSITION_REJECTION_CODES)[number];

/**
 * Why: Categories map directly onto HTTP status codes in apps/api:
 * authorization -> 403, conflict -> 409, validation -> 400.
 */
export const TRANSITION_REJECTION_CATEGORIES = ['authorization', 'conflict', 'validation'] as const;

export type TransitionRejectionCategory = (typeof TRANSITION_REJECTION_CATEGORIES)[number];

export const MAX_REASON_NOTE_LENGTH = 500;

export interface DeliverySnapshot {
  status: DeliveryStatus;
  assignedDriverId: string | null;
}

/**
 * Why: Including `'system'` explicitly lets callers and tests pass system actors without
 * unsafe casts while the interactive evaluator rejects them cleanly with FORBIDDEN_ROLE.
 */
export interface TransitionActor {
  role: UserRole | 'system';
  driverProfileId?: string | null;
}

/**
 * Why: Policy flags keep the pure evaluator decoupled from slice rollout state.
 * `requireProof` defaults to `true` (fail closed) so Slice 3+ cannot accidentally skip
 * proof checks; Slice 1 passes `{ requireProof: false }` explicitly.
 */
export interface TransitionPolicy {
  requireProof: boolean;
}

export interface TransitionInput {
  delivery: DeliverySnapshot;
  actor: TransitionActor;
  action: DeliveryAction;
  targetDriverId?: string | null;
  reasonCode?: DeliveryReasonCode | null;
  reasonNote?: string | null;
  hasProofOfDelivery?: boolean;
  policy?: TransitionPolicy;
}

export interface TransitionSuccess {
  ok: true;
  fromStatus: DeliveryStatus;
  toStatus: DeliveryStatus;
  eventType: DeliveryTransitionEventType;
  previousAssignedDriverId: string | null;
  nextAssignedDriverId: string | null;
  reasonCode: DeliveryReasonCode | null;
  reasonNote: string | null;
}

/**
 * Why: Rejection details carry only enum values, field names, and bounds (never PII such as
 * recipient labels or user emails) so error responses remain safe to log and surface.
 */
export interface TransitionRejectionDetails {
  action: DeliveryAction;
  actorRole?: string;
  currentStatus?: DeliveryStatus;
  allowedFromStatuses?: readonly DeliveryStatus[];
  field?: 'targetDriverId' | 'reasonCode' | 'reasonNote';
  reasonCode?: DeliveryReasonCode;
  maxLength?: number;
}

export interface TransitionRejection {
  ok: false;
  code: TransitionRejectionCode;
  category: TransitionRejectionCategory;
  message: string;
  details: TransitionRejectionDetails;
}

export type TransitionResult = TransitionSuccess | TransitionRejection;

type InteractiveRole = 'dispatcher' | 'driver';

interface ActionRule {
  toStatus: DeliveryStatus;
  /**
   * Why: Per role source status lists prevent leaking dispatcher only source states (such as
   * `queued` on `report_exception`) to driver actors in error details or `getAllowedActions`.
   */
  allowedFromStatusesByRole: Partial<Record<InteractiveRole, readonly DeliveryStatus[]>>;
  allowedReasonCodes?: readonly DeliveryReasonCode[];
  requiresReasonCode?: boolean;
  acceptsReasonNote?: boolean;
  requiresTargetDriver?: boolean;
  clearsAssignedDriver?: boolean;
}

const ACTION_RULES: Record<DeliveryAction, ActionRule> = {
  // Why: Only a dispatcher may move a newly queued delivery onto a driver.
  assign: {
    toStatus: 'assigned',
    allowedFromStatusesByRole: {
      dispatcher: ['queued'],
    },
    requiresTargetDriver: true,
  },
  // Why: Reassign always resets status to `assigned` so the newly assigned driver must
  // explicitly accept the job; it also serves as a direct recovery path from failed/exception.
  reassign: {
    toStatus: 'assigned',
    allowedFromStatusesByRole: {
      dispatcher: ['assigned', 'accepted', 'en_route', 'arrived', 'failed', 'exception'],
    },
    allowedReasonCodes: REASSIGN_REASON_CODES,
    requiresReasonCode: true,
    acceptsReasonNote: true,
    requiresTargetDriver: true,
  },
  // Why: Unassign pulls an active job back into the dispatch queue and clears the driver.
  unassign: {
    toStatus: 'queued',
    allowedFromStatusesByRole: {
      dispatcher: ['assigned', 'accepted', 'en_route', 'arrived'],
    },
    allowedReasonCodes: REASSIGN_REASON_CODES,
    requiresReasonCode: false,
    acceptsReasonNote: true,
    clearsAssignedDriver: true,
  },
  // Why: Strict driver happy path step 1: driver acknowledges the assignment.
  accept: {
    toStatus: 'accepted',
    allowedFromStatusesByRole: {
      driver: ['assigned'],
    },
  },
  // Why: Strict driver happy path step 2: driver starts traveling toward the stop.
  start_route: {
    toStatus: 'en_route',
    allowedFromStatusesByRole: {
      driver: ['accepted'],
    },
  },
  // Why: Strict driver happy path step 3: driver reaches the destination.
  arrive: {
    toStatus: 'arrived',
    allowedFromStatusesByRole: {
      driver: ['en_route'],
    },
  },
  // Why: Strict driver happy path step 4: delivery completes only from `arrived`,
  // guarded by the fail closed proof of delivery policy.
  deliver: {
    toStatus: 'delivered',
    allowedFromStatusesByRole: {
      driver: ['arrived'],
    },
  },
  // Why: Both the assigned driver and dispatcher may mark an active attempt failed with a
  // structured failure reason; assignedDriverId is preserved for audit attribution.
  fail: {
    toStatus: 'failed',
    allowedFromStatusesByRole: {
      dispatcher: ['assigned', 'accepted', 'en_route', 'arrived'],
      driver: ['assigned', 'accepted', 'en_route', 'arrived'],
    },
    allowedReasonCodes: FAILURE_REASON_CODES,
    requiresReasonCode: true,
    acceptsReasonNote: true,
  },
  // Why: Dispatchers can flag exceptions from `queued` or any active status, while drivers
  // can only report exceptions on deliveries already assigned to them.
  report_exception: {
    toStatus: 'exception',
    allowedFromStatusesByRole: {
      dispatcher: ['queued', 'assigned', 'accepted', 'en_route', 'arrived'],
      driver: ['assigned', 'accepted', 'en_route', 'arrived'],
    },
    allowedReasonCodes: EXCEPTION_REASON_CODES,
    requiresReasonCode: true,
    acceptsReasonNote: true,
  },
  // Why: Requeue is the dispatcher recovery path returning failed or exception jobs to the
  // unassigned queue; optional free text note records recovery context.
  requeue: {
    toStatus: 'queued',
    allowedFromStatusesByRole: {
      dispatcher: ['failed', 'exception'],
    },
    acceptsReasonNote: true,
    clearsAssignedDriver: true,
  },
  // Why: Dispatchers may cancel any non terminal delivery with a structured cancellation
  // reason; assignedDriverId is preserved so audit history and offline driver feedback stay accurate.
  cancel: {
    toStatus: 'cancelled',
    allowedFromStatusesByRole: {
      dispatcher: ['queued', 'assigned', 'accepted', 'en_route', 'arrived', 'failed', 'exception'],
    },
    allowedReasonCodes: CANCELLATION_REASON_CODES,
    requiresReasonCode: true,
    acceptsReasonNote: true,
  },
};

const TERMINAL_STATUS_SET: ReadonlySet<DeliveryStatus> = new Set(TERMINAL_DELIVERY_STATUSES);

const ACTIVE_ASSIGNED_STATUS_SET: ReadonlySet<DeliveryStatus> = new Set(ACTIVE_ASSIGNED_STATUSES);

function isInteractiveRole(role: string): role is InteractiveRole {
  return role === 'dispatcher' || role === 'driver';
}

function normalizeOptionalString(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function reject(
  code: TransitionRejectionCode,
  category: TransitionRejectionCategory,
  message: string,
  details: TransitionRejectionDetails,
): TransitionRejection {
  return {
    ok: false,
    code,
    category,
    message,
    details,
  };
}

/**
 * Why: Shared terminal guard used by the state machine, API services, and UI badge/action logic.
 */
export function isTerminalStatus(status: DeliveryStatus): status is TerminalDeliveryStatus {
  return TERMINAL_STATUS_SET.has(status);
}

/**
 * Why: Prevents cross category reason mismatches (such as passing a cancellation reason on a
 * `fail` action) while keeping validation reusable in forms and server handlers.
 */
export function isValidReasonCodeForAction(
  action: DeliveryAction,
  reasonCode: DeliveryReasonCode,
): boolean {
  const allowed = ACTION_RULES[action].allowedReasonCodes;
  if (!allowed) {
    return false;
  }
  return allowed.includes(reasonCode);
}

/**
 * Why: Evaluates a single delivery transition using strict deterministic precedence:
 * 1. Role authorization (FORBIDDEN_ROLE)
 * 2. Driver assignment ownership (NOT_ASSIGNED_DRIVER)
 * 3. Terminal state lock (TERMINAL_STATE)
 * 4. Role specific source status compatibility (INVALID_TRANSITION)
 * 5. Action specific payload and policy guards
 *
 * Checking ownership before terminal state prevents unrelated drivers from probing whether
 * another driver's delivery reached `delivered` or `cancelled`, while preserving
 * `assignedDriverId` on `cancel` ensures the assigned driver still sees `TERMINAL_STATE`.
 */
export function evaluateDeliveryTransition(input: TransitionInput): TransitionResult {
  const { delivery, actor, action } = input;
  const rule = ACTION_RULES[action];

  // Step 1: Role authorization guard (blocks operations_manager, system, and cross role actions).
  if (!isInteractiveRole(actor.role)) {
    return reject(
      'FORBIDDEN_ROLE',
      'authorization',
      `Role "${actor.role}" is not permitted to perform "${action}".`,
      { action, actorRole: actor.role },
    );
  }

  const allowedFromStatuses = rule.allowedFromStatusesByRole[actor.role];
  if (!allowedFromStatuses) {
    return reject(
      'FORBIDDEN_ROLE',
      'authorization',
      `Role "${actor.role}" is not permitted to perform "${action}".`,
      { action, actorRole: actor.role },
    );
  }

  // Step 2: Driver ownership guard (checked before terminal state to prevent status probing).
  if (actor.role === 'driver') {
    const normalizedActorDriverId = normalizeOptionalString(actor.driverProfileId);
    if (
      normalizedActorDriverId === null ||
      delivery.assignedDriverId === null ||
      normalizedActorDriverId !== delivery.assignedDriverId
    ) {
      return reject(
        'NOT_ASSIGNED_DRIVER',
        'authorization',
        'Only the currently assigned driver may perform this action.',
        { action },
      );
    }
  }

  // Step 3: Terminal state lock (delivered and cancelled can never reopen).
  if (isTerminalStatus(delivery.status)) {
    return reject(
      'TERMINAL_STATE',
      'conflict',
      `Delivery is in terminal status "${delivery.status}" and cannot accept "${action}".`,
      { currentStatus: delivery.status, action },
    );
  }

  // Step 4: Role specific source status compatibility.
  if (!allowedFromStatuses.includes(delivery.status)) {
    return reject(
      'INVALID_TRANSITION',
      'conflict',
      `Action "${action}" is not allowed from status "${delivery.status}".`,
      { currentStatus: delivery.status, action, allowedFromStatuses },
    );
  }

  // Step 5a: Target driver guard for assign and reassign.
  let nextAssignedDriverId: string | null = delivery.assignedDriverId;
  if (rule.requiresTargetDriver) {
    const normalizedTargetDriverId = normalizeOptionalString(input.targetDriverId);
    if (normalizedTargetDriverId === null) {
      return reject(
        'TARGET_DRIVER_REQUIRED',
        'validation',
        `Action "${action}" requires a non empty targetDriverId.`,
        { action, field: 'targetDriverId' },
      );
    }

    // Why: Reassigning an active delivery to the same driver is a no op mistake, whereas
    // reassigning back to the same driver from `failed` or `exception` is a valid retry.
    if (
      action === 'reassign' &&
      ACTIVE_ASSIGNED_STATUS_SET.has(delivery.status) &&
      normalizedTargetDriverId === delivery.assignedDriverId
    ) {
      return reject(
        'SAME_DRIVER_REASSIGNMENT',
        'conflict',
        'Cannot reassign an active delivery to the same driver.',
        { currentStatus: delivery.status, action },
      );
    }

    nextAssignedDriverId = normalizedTargetDriverId;
  } else if (rule.clearsAssignedDriver) {
    nextAssignedDriverId = null;
  }

  // Step 5b: Reason code and note guards.
  let normalizedReasonCode: DeliveryReasonCode | null = null;
  let normalizedReasonNote: string | null = null;

  if (rule.allowedReasonCodes) {
    const providedReasonCode = input.reasonCode ?? null;
    if (providedReasonCode === null) {
      if (rule.requiresReasonCode) {
        return reject(
          'REASON_REQUIRED',
          'validation',
          `Action "${action}" requires a reasonCode.`,
          { action, field: 'reasonCode' },
        );
      }
    } else if (!isValidReasonCodeForAction(action, providedReasonCode)) {
      return reject(
        'INVALID_REASON_CODE',
        'validation',
        `Reason code "${providedReasonCode}" is not valid for action "${action}".`,
        { action, field: 'reasonCode', reasonCode: providedReasonCode },
      );
    } else {
      normalizedReasonCode = providedReasonCode;
    }
  }

  if (rule.acceptsReasonNote) {
    normalizedReasonNote = normalizeOptionalString(input.reasonNote);
    if (normalizedReasonCode === 'other' && normalizedReasonNote === null) {
      return reject(
        'REASON_NOTE_REQUIRED',
        'validation',
        'A non empty reasonNote is required when reasonCode is "other".',
        { action, field: 'reasonNote' },
      );
    }
    if (normalizedReasonNote !== null && normalizedReasonNote.length > MAX_REASON_NOTE_LENGTH) {
      return reject(
        'REASON_NOTE_TOO_LONG',
        'validation',
        `reasonNote must not exceed ${MAX_REASON_NOTE_LENGTH} characters.`,
        { action, field: 'reasonNote', maxLength: MAX_REASON_NOTE_LENGTH },
      );
    }
  }

  // Step 5c: Fail closed proof of delivery guard on `deliver`.
  if (action === 'deliver') {
    const requireProof = input.policy?.requireProof ?? true;
    if (requireProof && input.hasProofOfDelivery !== true) {
      return reject(
        'PROOF_REQUIRED',
        'conflict',
        'Proof of delivery is required before marking a delivery as delivered.',
        { action },
      );
    }
  }

  return {
    ok: true,
    fromStatus: delivery.status,
    toStatus: rule.toStatus,
    eventType: `delivery.${action}`,
    previousAssignedDriverId: delivery.assignedDriverId,
    nextAssignedDriverId,
    reasonCode: normalizedReasonCode,
    reasonNote: normalizedReasonNote,
  };
}

/**
 * Why: Computes the ordered list of actions a user can trigger on a delivery (passing
 * steps 1 through 4: role, driver ownership, non terminal, and status compatibility) so
 * web and mobile UIs render only valid controls without duplicating transition rules.
 */
export function getAllowedActions(input: {
  delivery: DeliverySnapshot;
  actor: TransitionActor;
}): DeliveryAction[] {
  const { delivery, actor } = input;

  if (!isInteractiveRole(actor.role)) {
    return [];
  }

  if (actor.role === 'driver') {
    const normalizedActorDriverId = normalizeOptionalString(actor.driverProfileId);
    if (
      normalizedActorDriverId === null ||
      delivery.assignedDriverId === null ||
      normalizedActorDriverId !== delivery.assignedDriverId
    ) {
      return [];
    }
  }

  if (isTerminalStatus(delivery.status)) {
    return [];
  }

  const allowed: DeliveryAction[] = [];
  for (const action of DELIVERY_ACTIONS) {
    const allowedFromStatuses = ACTION_RULES[action].allowedFromStatusesByRole[actor.role];
    if (allowedFromStatuses && allowedFromStatuses.includes(delivery.status)) {
      allowed.push(action);
    }
  }
  return allowed;
}
