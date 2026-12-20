# 0003. Delivery State Machine

**Date**: 2026-12-20
**Status**: Accepted

## Summary

DispatchX models the full delivery lifecycle as a pure TypeScript state machine (a rule engine that checks every status change before it is allowed) in `@dispatchx/domain`, paired with shared Zod validation schemas in `@dispatchx/contracts`. Every status move uses one of 11 explicit named actions with strict role, ownership, reason, and proof guards so the API, web dashboard, and mobile app always enforce identical rules. Drivers progress strictly step by step, terminal states (`delivered` and `cancelled`) never reopen, and every rejection returns a machine readable code and HTTP category so offline retries and UI controls behave predictably.

## Requirements

**User stories**:
- As a dispatcher, I want clear rules for assigning, reassigning, unassigning, recovering, and cancelling deliveries so operational state never becomes inconsistent.
- As a driver, I want a strict step by step delivery flow and clear rejection reasons when an offline update arrives after a cancel or reassignment.
- As an operations manager, I want strict read only guarantees so reporting accounts can never mutate a delivery.
- As an engineer across API, web, and mobile, I want one shared zero dependency state machine and contract schema so server authority and client UI controls never drift.

**Acceptance criteria**:
- **AC-1**: `@dispatchx/domain` exports the runtime tuple constants (`DELIVERY_ACTIONS`, `TERMINAL_DELIVERY_STATUSES`, `FAILURE_REASON_CODES`, `EXCEPTION_REASON_CODES`, `CANCELLATION_REASON_CODES`, `REASSIGN_REASON_CODES`, `DELIVERY_REASON_CODES`, `TRANSITION_REJECTION_CODES`, `TRANSITION_REJECTION_CATEGORIES`) plus `isTerminalStatus`, `isValidReasonCodeForAction`, `evaluateDeliveryTransition`, and `getAllowedActions` with zero runtime dependencies and dual CJS and ESM `tsup` build output.
- **AC-2**: `evaluateDeliveryTransition` enforces the strict driver happy path (`assigned` → `accepted` → `en_route` → `arrived` → `delivered`), rejecting any skipped step (such as `assigned` → `deliver` or `accepted` → `arrive`) with `INVALID_TRANSITION` (`conflict`).
- **AC-3**: `evaluateDeliveryTransition` enforces dispatcher lifecycle and recovery transitions (`assign` from `queued`, `reassign` from active or `failed` or `exception` resetting to `assigned`, `unassign` from active to `queued` clearing `assignedDriverId`, `requeue` from `failed` or `exception` to `queued` clearing `assignedDriverId`, and `cancel` from any non terminal state preserving `assignedDriverId`), and rejects active state reassignment to the same trimmed driver ID with `SAME_DRIVER_REASSIGNMENT` while allowing same driver reassignment from `failed` or `exception`.
- **AC-4**: `delivered` and `cancelled` are strictly terminal; every action from either status is rejected with `TERMINAL_STATE` (`conflict`) for authorized actors who own the delivery, and both `driver` (on assigned active states) and `dispatcher` can trigger `fail` and `report_exception` while only `dispatcher` can trigger `requeue`, `reassign`, or `cancel`.
- **AC-5**: Role and ownership guards reject `operations_manager` and `system` (as well as any unsupported role) on every action with `FORBIDDEN_ROLE` (`authorization`), reject cross role actions (such as a dispatcher calling `accept` or a driver calling `cancel`), and reject a driver acting on an unassigned or other driver's delivery (or with a blank `driverProfileId`) with `NOT_ASSIGNED_DRIVER` (`authorization`), following the exact precedence: role → driver ownership → terminal state → state compatibility → action guards.
- **AC-6**: Action guards enforce a trimmed non empty `targetDriverId` on `assign` and `reassign`, a valid category matched `reasonCode` on `fail`, `report_exception`, `cancel`, and `reassign`, a trimmed non empty `reasonNote` (up to 500 characters) whenever `reasonCode === 'other'`, and `PROOF_REQUIRED` (`conflict`) on `deliver` when `policy.requireProof === true` (the fail closed default) and `hasProofOfDelivery !== true` (while permitting `deliver` when `policy.requireProof === false` is explicitly passed in Slice 1).
- **AC-7**: `@dispatchx/contracts` exports Zod v3 schemas (`DeliveryStatusSchema`, `DeliveryActionSchema`, `DeliveryReasonCodeSchema` as a deduplicated `z.enum`, `TransitionRejectionCodeSchema`, `TransitionRejectionCategorySchema`, and flat `DeliveryTransitionCommandSchema`) aligned to `@dispatchx/domain` constants and `CommandEnvelopeSchema`.
- **AC-8**: Vitest unit test suites in `packages/domain` and `packages/contracts` exhaustively verify every legal transition, forbidden transition, terminal state rejection, role and ownership rejection, evaluation precedence, input trimming and unused field normalization, reason and proof guards, `getAllowedActions` alignment with steps 1 through 4 (role, ownership, terminal, and status eligibility), and Zod schema validation, and `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` pass cleanly.

## Decision

**Chosen option**: Option 1: Pure TypeScript Action Table and Guard Evaluator in `@dispatchx/domain` with Zod Schemas in `@dispatchx/contracts`

Implement the delivery state machine as pure, deterministic TypeScript transition rules and guard functions in `@dispatchx/domain` with zero runtime dependencies, paired with matching Zod v3 request and enum schemas in `@dispatchx/contracts`.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

This feature introduces **zero database schema changes**. It operates on the existing `Delivery` (`status`, `assignedDriverId`, `version`) and `DeliveryEvent` (`eventType`, `fromStatus`, `toStatus`, `source`, `reason`, `payload`) tables defined in Spec 0002, and adds pure domain types in `@dispatchx/domain`:

| Domain Type | Values / Fields | Mapping & Notes |
|---|---|---|
| `DeliveryStatus` (existing) | `queued`, `assigned`, `accepted`, `en_route`, `arrived`, `delivered`, `failed`, `exception`, `cancelled` | Canonical statuses from Spec 0002; `delivered` and `cancelled` form `TERMINAL_DELIVERY_STATUSES` |
| `DeliveryAction` (`DELIVERY_ACTIONS`, 11 actions) | `assign`, `reassign`, `unassign`, `accept`, `start_route`, `arrive`, `deliver`, `fail`, `report_exception`, `requeue`, `cancel` | Each action targets one deterministic `toStatus` and maps to `DeliveryEvent.eventType` as `delivery.<action>` (alongside `delivery.created` for initial creation) |
| `FailureReasonCode` (`FAILURE_REASON_CODES`) | `recipient_unavailable`, `wrong_address`, `recipient_refused`, `access_restricted`, `package_damaged`, `other` | Valid for `fail` |
| `ExceptionReasonCode` (`EXCEPTION_REASON_CODES`) | `vehicle_issue`, `traffic_delay`, `weather_delay`, `package_issue`, `customer_request`, `other` | Valid for `report_exception` |
| `CancellationReasonCode` (`CANCELLATION_REASON_CODES`) | `customer_cancelled`, `duplicate_order`, `out_of_service_area`, `unable_to_fulfill`, `other` | Valid for `cancel` |
| `ReassignReasonCode` (`REASSIGN_REASON_CODES`) | `driver_unavailable`, `workload_rebalance`, `vehicle_breakdown`, `closer_driver`, `other` | Valid for `reassign` and optional on `unassign` |
| `DeliveryReasonCode` (`DELIVERY_REASON_CODES`) | Deduplicated union of the four reason code groups above (each `'other'` included once) | Localized in web and mobile UIs for English and Arabic; persisted in `DeliveryEvent.reason` and `DeliveryEvent.payload` |
| `DeliverySnapshot` | `{ status: DeliveryStatus; assignedDriverId: string \| null }` | Minimal delivery slice needed for pure transition evaluation |
| `TransitionActor` | `{ role: UserRole \| 'system'; driverProfileId?: string \| null }` | `driverProfileId` must be trimmed non empty when `role === 'driver'`; `'system'` is explicitly representable and rejected by interactive guards |
| `TransitionPolicy` | `{ requireProof: boolean }` | Fail closed: defaults to `{ requireProof: true }` when omitted; Slice 1 passes `{ requireProof: false }` explicitly |
| `TransitionInput` | `{ delivery: DeliverySnapshot; actor: TransitionActor; action: DeliveryAction; targetDriverId?: string \| null; reasonCode?: DeliveryReasonCode \| null; reasonNote?: string \| null; hasProofOfDelivery?: boolean; policy?: TransitionPolicy }` | Pure input passed identically by API, web, and mobile |
| `TransitionSuccess` | `{ ok: true; fromStatus: DeliveryStatus; toStatus: DeliveryStatus; eventType: \`delivery.\${DeliveryAction}\`; previousAssignedDriverId: string \| null; nextAssignedDriverId: string \| null; reasonCode: DeliveryReasonCode \| null; reasonNote: string \| null }` | Exact normalized fields the API persists to `Delivery` and `DeliveryEvent` (`DeliveryEvent.reason = reasonCode`, `DeliveryEvent.payload = { reasonCode, reasonNote, previousAssignedDriverId, nextAssignedDriverId }`) |
| `TransitionRejection` | `{ ok: false; code: TransitionRejectionCode; category: TransitionRejectionCategory; message: string; details: TransitionRejectionDetails }` | `category` (`TRANSITION_REJECTION_CATEGORIES`) is `'authorization' \| 'conflict' \| 'validation'`, mapping to HTTP 403, 409, and 400 |

### State transitions

Every legal `(action, fromStatus) → toStatus` pair is listed below. Any pair not listed is forbidden and rejected with `INVALID_TRANSITION`.

| Action (`eventType`) | Allowed `fromStatus` | `toStatus` | Allowed Actors | `nextAssignedDriverId` | Required Guards |
|---|---|---|---|---|---|
| `assign` | `queued` | `assigned` | `dispatcher` | `targetDriverId` | Non empty `targetDriverId` |
| `reassign` | `assigned`, `accepted`, `en_route`, `arrived`, `failed`, `exception` | `assigned` | `dispatcher` | `targetDriverId` | Non empty `targetDriverId`; not equal to current `assignedDriverId` when `fromStatus` is active (`assigned`, `accepted`, `en_route`, `arrived`); `reasonCode` in `ReassignReasonCode`; `reasonNote` if `other` |
| `unassign` | `assigned`, `accepted`, `en_route`, `arrived` | `queued` | `dispatcher` | `null` | Optional `reasonCode` in `ReassignReasonCode`; `reasonNote` if `other` |
| `accept` | `assigned` | `accepted` | `driver` (assigned) | Unchanged | `actor.driverProfileId === delivery.assignedDriverId` |
| `start_route` | `accepted` | `en_route` | `driver` (assigned) | Unchanged | `actor.driverProfileId === delivery.assignedDriverId` |
| `arrive` | `en_route` | `arrived` | `driver` (assigned) | Unchanged | `actor.driverProfileId === delivery.assignedDriverId` |
| `deliver` | `arrived` | `delivered` | `driver` (assigned) | Unchanged | `actor.driverProfileId === delivery.assignedDriverId`; if `policy.requireProof === true`, `hasProofOfDelivery === true` |
| `fail` | `assigned`, `accepted`, `en_route`, `arrived` | `failed` | `driver` (assigned), `dispatcher` | Unchanged | `reasonCode` in `FailureReasonCode`; `reasonNote` if `other` |
| `report_exception` | `queued`, `assigned`, `accepted`, `en_route`, `arrived` | `exception` | `dispatcher` (all 5), `driver` (assigned, excluding `queued`) | Unchanged | `reasonCode` in `ExceptionReasonCode`; `reasonNote` if `other` |
| `requeue` | `failed`, `exception` | `queued` | `dispatcher` | `null` | Optional `reasonNote` (trimmed, max 500 chars) |
| `cancel` | `queued`, `assigned`, `accepted`, `en_route`, `arrived`, `failed`, `exception` | `cancelled` | `dispatcher` | Unchanged | `reasonCode` in `CancellationReasonCode`; `reasonNote` if `other` |

**Transition table structure and normalization rules**:
- Model `allowedFromStatuses` **per role** on each action entry so `driver` never sees `queued` as an allowed source status for `report_exception`.
- Note on `queued` → `report_exception`: when a queued delivery enters `exception` with `assignedDriverId: null`, the intended recovery path to assign a driver is `requeue` → `assign` (or `reassign` with a reason code if assigning directly from `exception`).
- **Input trimming and unused fields**: Trim `targetDriverId`, `actor.driverProfileId`, and `reasonNote` before validation. Blank or whitespace only `reasonNote` normalizes to `null`. `nextAssignedDriverId` uses the trimmed `targetDriverId` on `assign` and `reassign`, and `SAME_DRIVER_REASSIGNMENT` compares the trimmed `targetDriverId` against `delivery.assignedDriverId`. Actions that do not use `reasonCode` (`assign`, `accept`, `start_route`, `arrive`, `deliver`, `requeue`) ignore any passed `reasonCode` (returning `reasonCode: null`, and `isValidReasonCodeForAction` returns `false` for those actions; `requeue` accepts an optional free text `reasonNote` intentionally). Actions that do not use `targetDriverId` ignore it cleanly.

**Evaluation precedence** (deterministic check order inside `evaluateDeliveryTransition`):
1. **Role check**: If `actor.role` is not permitted to perform `action` (including `operations_manager`, `system`, and any unrecognized role), reject with `FORBIDDEN_ROLE` (`authorization`, details `{ action, actorRole }`).
2. **Driver ownership check**: If `actor.role === 'driver'`, require trimmed non empty `actor.driverProfileId`, non null `delivery.assignedDriverId`, and `actor.driverProfileId.trim() === delivery.assignedDriverId`; otherwise reject with `NOT_ASSIGNED_DRIVER` (`authorization`, details `{ action }`).
3. **Terminal state check**: If `isTerminalStatus(delivery.status)` is `true` (`delivered` or `cancelled`), reject with `TERMINAL_STATE` (`conflict`, details `{ currentStatus: delivery.status, action }`).
4. **State compatibility check**: If `delivery.status` is not in the action's role specific `allowedFromStatuses` list, reject with `INVALID_TRANSITION` (`conflict`, details `{ currentStatus: delivery.status, action, allowedFromStatuses }`).
5. **Action specific guards**:
   - `assign` and `reassign`: require trimmed non empty `targetDriverId` (`TARGET_DRIVER_REQUIRED`, `validation`, details `{ action, field: 'targetDriverId' }`).
   - `reassign` on active states (`assigned`, `accepted`, `en_route`, `arrived`): reject when trimmed `targetDriverId === delivery.assignedDriverId` (`SAME_DRIVER_REASSIGNMENT`, `conflict`, details `{ currentStatus: delivery.status, action }`).
   - `fail`, `report_exception`, `cancel`, `reassign`: require `reasonCode` (`REASON_REQUIRED`, `validation`, details `{ action, field: 'reasonCode' }`) and verify `isValidReasonCodeForAction(action, reasonCode)` (`INVALID_REASON_CODE`, `validation`, details `{ action, field: 'reasonCode', reasonCode }`).
   - Optional `unassign` when `reasonCode` is provided: verify `isValidReasonCodeForAction('unassign', reasonCode)` (`INVALID_REASON_CODE`, `validation`).
   - Whenever an accepted `reasonCode === 'other'`: require trimmed non empty `reasonNote` (`REASON_NOTE_REQUIRED`, `validation`, details `{ action, field: 'reasonNote' }`).
   - Any provided `reasonNote` on actions that carry notes (`fail`, `report_exception`, `cancel`, `reassign`, `unassign`, `requeue`): reject when trimmed length exceeds 500 characters (`REASON_NOTE_TOO_LONG`, `validation`, details `{ action, field: 'reasonNote', maxLength: 500 }`).
   - `deliver`: when `(policy?.requireProof ?? true) === true` and `hasProofOfDelivery !== true`, reject with `PROOF_REQUIRED` (`conflict`, details `{ action }`).

### API surface

This foundation exposes pure TypeScript functions from `@dispatchx/domain` and Zod v3 schemas from `@dispatchx/contracts` (REST endpoints consuming them land in Slice 1 and Slice 2):

| Surface | Signature / Export | Key Inputs | Key Outputs | Auth / Scope | Key Errors |
|---|---|---|---|---|---|
| `evaluateDeliveryTransition` | `(input: TransitionInput) => TransitionResult` | `delivery`, `actor`, `action`, optional `targetDriverId`, `reasonCode`, `reasonNote`, `hasProofOfDelivery`, `policy` | `TransitionSuccess` or `TransitionRejection` | Pure evaluator (role and ownership checked via `actor`) | `FORBIDDEN_ROLE`, `TERMINAL_STATE`, `NOT_ASSIGNED_DRIVER`, `INVALID_TRANSITION`, `TARGET_DRIVER_REQUIRED`, `SAME_DRIVER_REASSIGNMENT`, `REASON_REQUIRED`, `INVALID_REASON_CODE`, `REASON_NOTE_REQUIRED`, `REASON_NOTE_TOO_LONG`, `PROOF_REQUIRED` |
| `getAllowedActions` | `(input: { delivery: DeliverySnapshot; actor: TransitionActor }) => DeliveryAction[]` | `delivery` (`status`, `assignedDriverId`), `actor` (`role`, `driverProfileId`) | Ordered list (in `DELIVERY_ACTIONS` canonical order) of actions passing steps 1 through 4 (role, ownership, terminal, and status checks) | Pure UI helper (never replaces server validation) | Returns `[]` for `operations_manager`, `system`, terminal deliveries, or unassigned drivers |
| `isTerminalStatus` | `(status: DeliveryStatus) => boolean` | `status` | `true` for `delivered` or `cancelled`, else `false` | Pure helper | None |
| `isValidReasonCodeForAction` | `(action: DeliveryAction, reasonCode: DeliveryReasonCode) => boolean` | `action`, `reasonCode` | `true` if `reasonCode` belongs to the action's allowed category (`fail`, `report_exception`, `cancel`, `reassign`, `unassign`), `false` otherwise | Pure helper | None |
| `DeliveryTransitionCommandSchema` (`@dispatchx/contracts`) | Flat Zod v3 `CommandEnvelopeSchema.extend(...)` (no `.superRefine`, leaving action guards to `evaluateDeliveryTransition` so clients receive structured `TransitionRejectionCode`s) | `commandId`, optional `expectedVersion`, optional `clientOccurredAtUtc`, `action`, `targetDriverId` (UUID `.nullable().optional()`), `reasonCode` (`.nullable().optional()`), `reasonNote` (`.trim().max(500).nullable().optional()`) | Typed `DeliveryTransitionCommand` | Shared REST request contract for Slice 1+ | Zod validation error (`400`) on unknown action, malformed UUID, or oversized note |
| Enum schemas (`@dispatchx/contracts`) | `DeliveryStatusSchema`, `DeliveryActionSchema`, `DeliveryReasonCodeSchema` (deduplicated `z.enum`), `TransitionRejectionCodeSchema`, `TransitionRejectionCategorySchema` | Raw string or enum values | Typed domain values | Shared by API, web, and mobile | Zod validation error on unknown values |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Any transition evaluation | `delivery.status`, `delivery.assignedDriverId` | Authoritative `Delivery` row read inside the tenant scoped Prisma transaction on `apps/api` (or cached query data on web and mobile for UI button hints only) |
| Any transition evaluation | `actor.role`, `actor.driverProfileId` | Authenticated JWT membership context (`Membership.role` and linked `DriverProfile.id`) populated by Feature 5 on `apps/api` |
| Any transition evaluation | `action`, `targetDriverId`, `reasonCode`, `reasonNote` | Validated `DeliveryTransitionCommandSchema` request payload from client (`packages/contracts`) |
| `assign` and `reassign` target driver eligibility | Valid active driver in same organization | Verified by `apps/api` before committing (`DriverProfile` exists in `organizationId`, `activeStatus !== 'inactive'`, and `deactivatedAt === null`; composite FK in Spec 0002 also blocks cross org references) |
| `deliver` proof guard | `policy.requireProof` | Server feature policy flag (defaults fail closed to `true`; Slice 1 explicitly passes `false`, Slice 3+ uses `true`) |
| `deliver` proof guard | `hasProofOfDelivery` | Derived by `apps/api` from checking whether at least one valid `ProofOfDelivery` row exists for `(organizationId, deliveryId)` inside the transition transaction (Slice 3) |
| Audit persistence (`DeliveryEvent`) | `eventType`, `fromStatus`, `toStatus`, `reason`, `payload` | Returned directly by `TransitionSuccess` (`eventType: delivery.<action>`, `reason: reasonCode`, `payload: { reasonCode, reasonNote, previousAssignedDriverId, nextAssignedDriverId }`) |
| HTTP error mapping (`apps/api`) | HTTP status (`403`, `409`, `400`) and `ApiErrorEnvelope.code` | Mapped directly from `TransitionRejection.category` (`authorization` → 403, `conflict` → 409, `validation` → 400) and `TransitionRejection.code` |
| Offline outbox handling (`apps/mobile`, Slice 9) | Permanent rejection vs retry decision | `authorization`, `validation`, and `TERMINAL_STATE` / `INVALID_TRANSITION` / `SAME_DRIVER_REASSIGNMENT` are permanent rejections (stop retrying and show recovery UI); `PROOF_REQUIRED` is a dependency conflict that may retry once a queued proof upload completes |

### Key invariants

- **Server authority**: Clients may call `getAllowedActions` and `evaluateDeliveryTransition` to disable invalid buttons and provide fast feedback, but `apps/api` always re evaluates `evaluateDeliveryTransition` against the fresh database row inside `PrismaService.runTenantTransaction` (Spec 0002).
- **Zero illegal terminal exits**: Once `Delivery.status` reaches `delivered` or `cancelled`, no action in `DeliveryAction` can mutate it.
- **Deterministic single target per action**: Every `DeliveryAction` maps to exactly one `toStatus` and one `DeliveryEvent.eventType`, eliminating ambiguity in audit timelines and operations metrics.
- **Preserved attribution on cancel and fail**: `cancel` and `fail` preserve `assignedDriverId` so audit history and offline driver feedback know who held the job; only `unassign` and `requeue` clear `assignedDriverId` to `null`.
- **No silent "other" reasons**: Choosing `reasonCode: 'other'` always requires a non empty trimmed `reasonNote` (1 to 500 characters).
- **Zero framework dependencies in `@dispatchx/domain`**: The state machine imports no NestJS, Prisma, React, or Zod packages so it runs identically in Node, browsers, and Hermes on Android.

### Security model

- **Role matrix**: `dispatcher` executes dispatch and recovery actions (`assign`, `reassign`, `unassign`, `fail`, `report_exception`, `requeue`, `cancel`); `driver` executes field actions (`accept`, `start_route`, `arrive`, `deliver`, `fail`, `report_exception`) strictly on assigned deliveries; `operations_manager` has zero allowed transitions (`FORBIDDEN_ROLE` on every action).
- **Ownership boundary**: Every driver action requires `actor.driverProfileId.trim() === delivery.assignedDriverId`. Because ownership is checked **before** `TERMINAL_STATE`, an unrelated driver (or a previously assigned driver after reassignment) always receives `NOT_ASSIGNED_DRIVER` (`403`) and can never probe whether another driver's delivery reached `delivered` or `cancelled`. Meanwhile, because `cancel` and `fail` preserve `assignedDriverId`, the assigned driver whose job was cancelled still passes ownership and receives the clear `TERMINAL_STATE` (`409`) rejection.
- **No system backdoor**: Interactive `evaluateDeliveryTransition` rejects `system` actors. If a future slice introduces automated server transitions, they must be added as an explicit, reviewed extension to this spec.
- **No PII in rejection details**: `TransitionRejection.details` includes only enum values (`currentStatus`, `action`, `allowedFromStatuses`) and field names, never recipient names, addresses, or user emails.

### Critical test scenarios

- Happy path: `queued` → `assign` → `accept` → `start_route` → `arrive` → `deliver` (with `requireProof: false` and with `requireProof: true, hasProofOfDelivery: true`), verifies **AC-1**, **AC-2**, **AC-6**
- Skipped step rejection: driver calls `deliver` from `assigned`, `arrive` from `accepted`, or `start_route` from `assigned` and receives `INVALID_TRANSITION` (`conflict`), verifies **AC-2**
- Terminal state lock: authorized dispatcher and assigned driver attempt every action from `delivered` and `cancelled` and receive `TERMINAL_STATE` (`conflict`), verifies **AC-4**
- Reassign and recovery matrix: dispatcher reassigns active job to new driver (resets to `assigned`), rejects active reassign to same driver (`SAME_DRIVER_REASSIGNMENT`), recovers `failed` and `exception` via `requeue`, `reassign` (including same driver), or `cancel`, verifies **AC-3**, **AC-4**
- Authorization and ownership precedence: `operations_manager` and `system` receive `FORBIDDEN_ROLE` even on terminal deliveries; an unrelated driver acting on another driver's active or cancelled delivery receives `NOT_ASSIGNED_DRIVER`; an assigned driver sending late `arrive` after dispatcher `cancel` passes ownership (since `cancel` preserves `assignedDriverId`) and receives `TERMINAL_STATE`, verifies **AC-5**
- Reason and proof guards: `fail`, `report_exception`, `cancel`, and `reassign` reject missing or wrong category `reasonCode`, reject `other` with blank `reasonNote`, reject `reasonNote` over 500 characters, trim inputs cleanly, ignore unused fields, and `deliver` rejects missing proof by default (`policy` omitted or `requireProof: true`), verifies **AC-6**
- UI helper and contracts alignment: `getAllowedActions` returns canonical `DELIVERY_ACTIONS` order matching steps 1 through 4 of `evaluateDeliveryTransition` across all 9 statuses and 3 roles (never exposing `queued` to a driver for `report_exception`), and `DeliveryTransitionCommandSchema` validates valid commands while rejecting invalid actions or oversized notes, verifies **AC-1**, **AC-7**, **AC-8**

## Build plan

Ordered for the project's **Tracer Bullet** approach (prove the core domain engine first, wire the shared Zod contracts second, then lock everything down with exhaustive matrix tests across both workspaces):

1. Define `DeliveryAction`, categorized `DeliveryReasonCode` constants, `TERMINAL_DELIVERY_STATUSES`, transition types, and `isTerminalStatus` / `isValidReasonCodeForAction` helpers in `packages/domain/src/delivery-state-machine.ts` and export them from `packages/domain/src/index.ts`, satisfies **AC-1**, **AC-4**
2. Implement the pure `evaluateDeliveryTransition` rule table, deterministic evaluation precedence, action guards (`targetDriverId`, same driver check, reason category and `other` note check, `requireProof` policy check), and `getAllowedActions` helper in `packages/domain/src/delivery-state-machine.ts` with "why" comments on every rule and guard, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**
3. Add Zod v3 schemas (`DeliveryStatusSchema`, `DeliveryActionSchema`, `DeliveryReasonCodeSchema`, `TransitionRejectionCodeSchema`, `TransitionRejectionCategorySchema`, `DeliveryTransitionCommandSchema`) in `packages/contracts/src/index.ts` (or a dedicated `packages/contracts/src/delivery-transition.ts` re exported from `index.ts`), satisfies **AC-7**
4. Write exhaustive Vitest unit test suites in `packages/domain` and `packages/contracts` covering all legal transitions, illegal transitions, terminal states, role and ownership precedence, reason and proof guards, `getAllowedActions`, and Zod schemas, and verify `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` pass cleanly, satisfies **AC-8**

## Consequences

**Positive**:
- API, web dashboard, and mobile app share one single source of truth for delivery transitions, eliminating client and server drift.
- Zero runtime dependencies in `@dispatchx/domain` keep the mobile bundle small and avoid library lock in or Metro compatibility issues.
- Machine readable rejection codes and categories (`authorization`, `conflict`, `validation`) give Slice 1 REST endpoints and Slice 9 offline outbox clear, localized error handling.

**Negative / tradeoffs**:
- Adding a new status, action, or reason code requires updating the transition table and reason categories in `@dispatchx/domain` plus rebuilding `@dispatchx/contracts` before downstream apps see it.
- Keeping `DeliveryStop` transitions out of Feature 4 means Slice 2 or multi stop work will need an explicit API service layer rule to keep single stop status synchronized with `Delivery.status`.
- Defaulting `policy.requireProof` to `true` (fail closed) requires Slice 1 to pass `{ requireProof: false }` explicitly until Slice 3 lands.

## Follow-up

- [ ] When implementing Slice 1 (`Core dispatch loop`), pass `policy: { requireProof: false }` explicitly into `evaluateDeliveryTransition`, and switch to `policy: { requireProof: true }` in Slice 3 (`Proof of delivery`) once `ProofOfDelivery` upload lands.
- [ ] Align `apps/api/prisma/seed-northstar.ts` `eventType` values (`delivery.assigned` → `delivery.assign`, `delivery.en_route` → `delivery.start_route`) before Slice 1 so seeded events match the canonical `delivery.<action>` convention (keeping `delivery.created` for creation).
- [ ] In Slice 1 (`Core dispatch loop`), validate `targetDriverId` existence, same organization membership, and active status (`activeStatus !== 'inactive'`, `deactivatedAt === null`) in `apps/api` before committing `assign` or `reassign`.
- [ ] Add English and Arabic translation keys for all 11 `DeliveryAction` values, all `DeliveryReasonCode` values, and all `TransitionRejectionCode` values in Feature 7 (`Bilingual foundation`).
- [ ] Add a `Delivery state machine` section to `docs/QUESTION_BANK.md` when Feature 4 closes.
