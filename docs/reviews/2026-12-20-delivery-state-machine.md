# Review, uncommitted, 2026-12-20

**Reviewed by**: fresh review subagent (author on separate model)
**Scope**: 7 files, uncommitted (Feature 4: delivery state machine, GA tier)
**Verdict**: Approve with nits

## Summary
This change introduces the pure, zero-dependency delivery state machine in `@dispatchx/domain` (`evaluateDeliveryTransition`, `getAllowedActions`, `isTerminalStatus`, `isValidReasonCodeForAction`, and exported runtime tuples), extracts `CommandEnvelopeSchema` cleanly without breaking existing imports, and adds flat Zod v3 delivery transition schemas in `@dispatchx/contracts`. Implementation matches Spec 0003 across all 11 actions, 19 deduplicated reason codes, 11 rejection codes, role/ownership/terminal precedence, and fail-closed proof enforcement; `vitest` (36/36), `tsc --noEmit`, and `eslint` all pass cleanly. There are zero blockers or majors — only seven minor hardening, maintainability, and test-assertion gaps plus five small nits.

## Minor

### 🟡 Unguarded `ACTION_RULES[action]` lookup on runtime/prototype keys, `packages/domain/src/delivery-state-machine.ts:395`
**Problem**: Both `isValidReasonCodeForAction` (`packages/domain/src/delivery-state-machine.ts:395`) and `evaluateDeliveryTransition` (`packages/domain/src/delivery-state-machine.ts:416`) index the plain object `ACTION_RULES[action]` directly without checking `Object.hasOwn(ACTION_RULES, action)`.
**Why it matters**: Normal TypeScript callers and HTTP requests validated by `DeliveryTransitionCommandSchema` cannot pass unknown actions, but the module explicitly hardens against tampered runtime `actor.role` values (`['admin', '', 'DRIVER']`). If an unvalidated JS caller passes `'teleport'`, `'toString'`, or `'__proto__'`, `ACTION_RULES[action]` returns `undefined` or an inherited prototype value and throws an uncaught `TypeError` instead of returning `false` or a structured rejection.
**Suggested fix**: Guard lookups with `Object.hasOwn(ACTION_RULES, action)` (or switch `ACTION_RULES` to a `Map<DeliveryAction, ActionRule>`). Return `false` from `isValidReasonCodeForAction` and reject cleanly (e.g., `INVALID_TRANSITION` or a dedicated check) from `evaluateDeliveryTransition`.

### 🟡 Duplicated driver ownership guard, `packages/domain/src/delivery-state-machine.ts:441`
**Problem**: The driver ownership check (`normalizeOptionalString(actor.driverProfileId)` vs `delivery.assignedDriverId`) is duplicated verbatim in `evaluateDeliveryTransition` (`packages/domain/src/delivery-state-machine.ts:441-453`) and `getAllowedActions` (`packages/domain/src/delivery-state-machine.ts:593-604`).
**Why it matters**: If ownership rules evolve (for example, co-drivers or additional driver-status checks), one site can easily drift from the other, causing UI controls from `getAllowedActions` to diverge from authoritative transition evaluation.
**Suggested fix**: Extract a small shared helper (e.g., `isAssignedDriver(actor, delivery)`) and call it from both functions.

### 🟡 `ACTIVE_ASSIGNED_STATUSES` defined but repeated inline six times, `packages/domain/src/delivery-state-machine.ts:254`
**Problem**: `ACTIVE_ASSIGNED_STATUSES` (`['assigned', 'accepted', 'en_route', 'arrived']`) is declared at line 22, yet the same four-element literal is repeated inline six times in `ACTION_RULES` (lines 254, 265, 304, 305, 315, and 316).
**Why it matters**: Adding, removing, or renaming an active status requires editing seven locations instead of one, risking a silent mismatch between `SAME_DRIVER_REASSIGNMENT` and allowed source statuses.
**Suggested fix**: Reuse `ACTIVE_ASSIGNED_STATUSES` directly (and via spread such as `[...ACTIVE_ASSIGNED_STATUSES, 'failed', 'exception']` and `['queued', ...ACTIVE_ASSIGNED_STATUSES]`).

### 🟡 Uncopied internal array reference in `INVALID_TRANSITION` details, `packages/domain/src/delivery-state-machine.ts:469`
**Problem**: `evaluateDeliveryTransition` passes the module-level `allowedFromStatuses` array reference directly into `reject(..., { currentStatus: delivery.status, action, allowedFromStatuses })`, and the arrays inside `ACTION_RULES` are not frozen.
**Why it matters**: TypeScript's `readonly` protects compile-time consumers, but any JavaScript caller or untyped utility that sorts or mutates `result.details.allowedFromStatuses` would corrupt the global transition table for the lifetime of the server process.
**Suggested fix**: Return a shallow copy (`[...allowedFromStatuses]`) in `details` and/or freeze the status arrays in `ACTION_RULES`.

### 🟡 Domain tests miss several direct code/branch assertions, `packages/domain/src/delivery-state-machine.test.ts:446`
**Problem**: Although the `AC-8` matrix test checks that disallowed `(status, actor, action)` triples return some code inside `step1To4Rejections`, several behaviors called out in Spec 0003 lack direct assertions for their exact outcome:
- Padded `actor.driverProfileId` (e.g., whitespace around `DRIVER_A`) succeeding on a driver action.
- Driver with `driverProfileId: undefined` or `null`, and driver acting on an unassigned delivery (`delivery.assignedDriverId === null`), explicitly asserting `NOT_ASSIGNED_DRIVER`.
- Cross-role `dispatcher` calling `accept`/`start_route`/`arrive`/`deliver` and `driver` calling `assign`/`unassign` explicitly asserting `FORBIDDEN_ROLE` (the matrix test accepts any step 1–4 rejection).
- Dispatcher illegal `fromStatus` moves (`assign` from non-`queued`, `requeue` from non-`failed`/`exception`, `unassign` from non-active) explicitly asserting `INVALID_TRANSITION`.
- Direct checks for `reassign` with blank `targetDriverId`, `requeue` with `reasonNote` over 500 characters (exercising `acceptsReasonNote` without `allowedReasonCodes`), `unassign` with `reasonCode: 'other'` and no note, and `isValidReasonCodeForAction('reassign', invalidCode)` (`packages/domain/src/delivery-state-machine.test.ts:629-650`).
**Why it matters**: With `vitest` configured, relying solely on `step1To4Rejections.has(...)` would let a regression that swaps `FORBIDDEN_ROLE` for `INVALID_TRANSITION` (or omits trimming `actor.driverProfileId`!) pass undetected.
**Suggested fix**: Add targeted assertions for the exact expected `code` and `category` on these paths, including a padded `actor.driverProfileId` happy-path test and `requeue` note-length boundary test.

### 🟡 One-way `DELIVERY_REASON_CODES` completeness check, `packages/domain/src/delivery-state-machine.test.ts:54`
**Problem**: The test verifies that every code from `FAILURE_REASON_CODES`, `EXCEPTION_REASON_CODES`, `CANCELLATION_REASON_CODES`, and `REASSIGN_REASON_CODES` appears in `DELIVERY_REASON_CODES`, but does not check the reverse direction.
**Why it matters**: If a reason code is removed from its category tuple and accidentally left behind in `DELIVERY_REASON_CODES`, the test still passes and `@dispatchx/contracts` keeps accepting an unusable code that `isValidReasonCodeForAction` always rejects.
**Suggested fix**: Assert exact set equality between `DELIVERY_REASON_CODES` and the union of the four category tuples.

### 🟡 Contract schema tests miss whitespace-only `reasonNote` and direct invalid `action` / float `expectedVersion`, `packages/contracts/src/delivery-transition.test.ts:42`
**Problem**: `delivery-transition.test.ts` covers trimming of padded non-empty strings, but does not test whitespace-only `reasonNote: '   '` (which trims to `''`, not `null`), invalid/missing `action` directly on `DeliveryTransitionCommandSchema` (only on `DeliveryActionSchema`), or non-integer `expectedVersion` (e.g., `1.5`).
**Why it matters**: Callers building UI forms or API handlers against `DeliveryTransitionCommandSchema` should have contract tests locking down how empty/whitespace notes pass through to `evaluateDeliveryTransition` and how bad `action`/`expectedVersion` payloads fail at the HTTP boundary.
**Suggested fix**: Add brief assertions covering `reasonNote: '   '` (documenting the `''` output normalized later by `evaluateDeliveryTransition`), invalid `action` on `DeliveryTransitionCommandSchema`, and non-integer `expectedVersion`.

## Nits
- ⚪ `packages/domain/src/delivery-state-machine.ts:424` (and `:526`), `FORBIDDEN_ROLE` and `INVALID_REASON_CODE` echo raw unvalidated `actor.role` / `reasonCode` values into `message` and `details`, softening the line 204 "enum values only" guarantee if boundary validation is ever bypassed.
- ⚪ `packages/domain/src/index.ts:4`, stale comment says transition rules "are implemented in Feature 4" even though line 74 now exports `./delivery-state-machine`.
- ⚪ `packages/domain/src/delivery-state-machine.test.ts:749`, the malformed `queued` + assigned-driver `getAllowedActions` check sits inside the `for (const actor of actors)` loop so it runs identically twice; also lines 452, 503, 515, and 526 omit `result.category` assertions.
- ⚪ `packages/contracts/src/delivery-transition.ts:39`, `.trim()` runs before `.max(MAX_REASON_NOTE_LENGTH)` — whitespace-only `'   '` parses to `''` instead of `null` (handled cleanly downstream by `evaluateDeliveryTransition`), and huge whitespace payloads rely on the HTTP body-size limit before `.max()` rejects them.
- ⚪ `docs/specs/0003-delivery-state-machine/index.md:174`, follow-up item references `apps/api/prisma/seed-northstar.ts`, whereas the actual file path is `apps/api/src/prisma/seed-northstar.ts` (note for future Slice 1 cleanup).

## Strengths
- Clean separation of concerns and zero runtime dependencies in `@dispatchx/domain`, with `DeliveryTransitionCommandSchema` kept as a flat `CommandEnvelopeSchema.extend(...)` (no `.superRefine`) so `nestjs-zod` and OpenAPI stay clean while business rejections return structured machine-readable codes.
- Strong security-aware design: driver ownership is checked before `TERMINAL_STATE` to block terminal-status probing, `cancel` preserves `assignedDriverId` so assigned drivers still receive `TERMINAL_STATE`, `deliver` fails closed (`requireProof` defaults to `true`, checked strictly with `!== true`), `system` and `operations_manager` are blocked on all actions, and `NOT_ASSIGNED_DRIVER` / `SAME_DRIVER_REASSIGNMENT` omit driver UUIDs from `details`.
- Excellent `AC-8` bidirectional matrix property test proving `getAllowedActions` aligns with steps 1–4 of `evaluateDeliveryTransition` across all 9 statuses, 5 actors, and 11 actions, plus thorough Arabic Unicode `reasonNote` trimming and exact 500-character boundary tests.
- Clear, purposeful "why" comments across modules, transition rules, guards, and contract schemas, matching `AGENTS.md`.
- Clean non-breaking extraction of `CommandEnvelopeSchema` into `packages/contracts/src/command-envelope.ts` re-exported from `packages/contracts/src/index.ts`.

## Test coverage
All 36 unit tests pass (`@dispatchx/domain`: 26, `@dispatchx/contracts`: 10), `tsc --noEmit` passes in both packages, and `eslint` reports zero issues on all 7 reviewed files. Core happy paths, skipped driver steps, active vs recovery reassignment, terminal locks, ownership-before-terminal precedence, proof fail-closed defaults, Arabic 500-char boundaries, unused-field normalization, `getAllowedActions` step 1–4 alignment, and Zod enum alignment are well covered. Remaining gaps are the targeted direct assertions listed under Minor above (padded `actor.driverProfileId`, explicit `FORBIDDEN_ROLE` / `INVALID_TRANSITION` / `NOT_ASSIGNED_DRIVER` assertions outside the generic `step1To4Rejections` check, reverse `DELIVERY_REASON_CODES` equality, `requeue` note-length overflow, `unassign` with `'other'`, invalid `isValidReasonCodeForAction('reassign', ...)`, and whitespace-only `reasonNote` / invalid `action` / float `expectedVersion` in contract tests).
