# Verify: delivery state machine · spec 0003 · updated 2026-12-20
_Steps derived from spec 0003 acceptance criteria and value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [x] `pnpm --filter @dispatchx/domain build` → emits dual `dist/index.js` (CJS), `dist/index.mjs` (ESM), and `.d.ts` files with zero runtime dependencies in `packages/domain/package.json` → AC-1
- [x] `pnpm --filter @dispatchx/domain test` → all 22 tests pass across `index.test.ts` and `delivery-state-machine.test.ts`, covering all 11 actions, strict driver happy path, skipped step rejection (`INVALID_TRANSITION`), dispatcher lifecycle and active same driver reassignment rejection (`SAME_DRIVER_REASSIGNMENT`), recovery same driver reassignment, terminal lock (`TERMINAL_STATE`), role and ownership precedence (`FORBIDDEN_ROLE` → `NOT_ASSIGNED_DRIVER` → `TERMINAL_STATE`), reason and fail closed proof guards, input trimming, unused field normalization, and `getAllowedActions` matrix alignment → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-8
- [x] `pnpm --filter @dispatchx/contracts test` → all 9 tests pass across `index.test.ts` and `delivery-transition.test.ts`, confirming deduplicated `DeliveryReasonCodeSchema`, aligned enum schemas, flat `DeliveryTransitionCommandSchema`, UUID validation, and trimmed 500 character `reasonNote` cap → AC-7
- [x] `pnpm build; pnpm typecheck; pnpm lint; pnpm test` → full monorepo builds, typechecks, lints, and passes unit tests across `@dispatchx/domain`, `@dispatchx/contracts`, `@dispatchx/api`, `@dispatchx/web`, and `@dispatchx/mobile` → AC-8

## Value sourcing checks
- [x] Proof policy default vs Slice 1 opt out: confirm `evaluateDeliveryTransition` on `deliver` rejects with `PROOF_REQUIRED` when `policy` is omitted, and succeeds when `policy: { requireProof: false }` is passed → AC-6
- [x] Offline driver ownership vs terminal precedence: confirm an assigned driver calling `arrive` on a cancelled delivery receives `TERMINAL_STATE` (`conflict`), while an unrelated driver calling `arrive` on that same cancelled delivery receives `NOT_ASSIGNED_DRIVER` (`authorization`) → AC-5
- [x] Audit payload mapping: confirm `TransitionSuccess` returns `eventType: delivery.<action>`, `previousAssignedDriverId`, trimmed `nextAssignedDriverId`, `reasonCode`, and trimmed `reasonNote` (or `null` for blank notes and unused fields) → AC-3, AC-6

## Acceptance-criteria coverage
- AC-1 covered by domain build and domain test · AC-2 covered by domain test · AC-3 covered by domain test and audit payload check · AC-4 covered by domain test · AC-5 covered by domain test and offline precedence check · AC-6 covered by domain test, proof policy check, and audit payload check · AC-7 covered by contracts test · AC-8 covered by full monorepo sweep
