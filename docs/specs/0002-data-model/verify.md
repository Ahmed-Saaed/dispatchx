# Verify: Data model · spec 0002 · updated 2026-12-20
_Steps derived from spec 0002 acceptance criteria and Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [x] Inspect the live Neon `dispatchx` database schema via Neon MCP (`get_database_tables`) → confirmed all 14 snake_case tables (`organizations`, `users`, `memberships`, `organization_invites`, `refresh_tokens`, `vehicles`, `driver_profiles`, `deliveries`, `delivery_stops`, `delivery_events`, `driver_locations`, `proofs_of_delivery`, `realtime_outbox`, `device_push_tokens`) exist → AC-1
- [x] Inspect `organizations`, `deliveries`, `information_schema.columns`, and `pg_constraint` in Neon → confirmed `northstar-courier` has `default_timezone = 'Africa/Cairo'`, `location_retention_days = 30`, 3 Cairo deliveries (`NS-1001` `queued`, `NS-1002` `assigned`, `NS-1003` `en_route`), no recipient phone or email columns, and all 20 PostgreSQL `CHECK` constraints live → AC-8, AC-9

## Commands
- [x] `pnpm --filter @dispatchx/api exec prisma migrate status` → reported `Database schema is up to date!` with 1 applied baseline migration → AC-1
- [x] `pnpm --filter @dispatchx/api prisma:migrate:dev` → reported `Already in sync, no schema change or pending migration was found.` (zero shadow database drift with all 20 CHECK constraints intact) → AC-1, AC-3, AC-4, AC-5, AC-6, AC-8
- [x] `pnpm --filter @dispatchx/api prisma:seed` run twice back to back → both runs succeeded with the same `northstar-courier` organization ID (`0a4450dd-9007-49ff-8bcf-842bc188e65b`) and 3 deliveries, and mutated delivery preservation (`update: {}`) passed in integration test → AC-9
- [x] `node --env-file=apps/api/.env apps/api/dist/main.js` + `GET http://localhost:3000/v1/health` → returned `HTTP 200` with `{"status":"ok","service":"dispatchx-api","database":"connected"}` against live Neon → AC-1, AC-9
- [x] `pnpm --filter @dispatchx/api test:integration` → all 8 PostgreSQL integration tests passed against Neon (37.3s), exercising:
  - Cross organization composite FK rejection (`DriverProfile` from Org B attached to `Delivery` in Org A, and `RefreshToken` across orgs fail with `P2003`; tenant wrapper cross read returns `null`) → AC-2
  - Multi organization `Membership` roles for one `User`, duplicate membership `P2002`, and uppercase `email` / `slug` CHECK rejection → AC-3
  - Idempotent replay for both user (`actorKey = actorUserId`) and system (`actorKey = 'system'`) commands outside aborted transactions, plus `409 Conflict` on mismatched `deliveryId` or `eventType`, with `occurredAtServer` sourced from PostgreSQL `now()` → AC-4
  - Optimistic concurrency (`Delivery.version` incremented on every write, stale `expectedVersion` returns `409 Conflict` with `currentVersion`, missing or cross org delivery returns `404 NotFound`) → AC-5
  - Coordinate and accuracy finite CHECK constraints (`lat = 95`, `accuracyM = NaN`, mismatched `source = 'simulated'` / `isSimulated = false` rejected), monotonic and +5 minute clock skew guards on `DriverProfile.last*`, and snapshot clearing on `setDriverShiftStatus('offline')` → AC-6
  - `1:N` extensible `ProofOfDelivery` (`photo` with unique `objectKey` plus `pin` with `objectKey = null` and `metadata` JSONB), `ON DELETE RESTRICT` blocking hard deletes on referenced `DriverProfile` and `Vehicle`, and `Organization.locationRetentionDays` defaulting to `30` → AC-7, AC-8
  - `PrismaService.forOrganization` rejecting malformed UUID with `400` and failing closed with `503` when `DATABASE_URL` is unset → AC-9
- [x] `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` → all workspace packages built (4/4), typechecked (7/7), linted cleanly, and passed unit tests (5/5 tasks) without requiring database secrets → AC-1, AC-9

## Acceptance-criteria coverage
- AC-1 covered by live Neon table check, `prisma migrate status`, `prisma:migrate:dev`, live `/v1/health`, and workspace build/typecheck
- AC-2 covered by `test:integration` cross organization FK and tenant wrapper read isolation tests
- AC-3 covered by `test:integration` multi org membership and lowercase CHECK tests
- AC-4 covered by `test:integration` user and system idempotency replay and mismatch `409` tests
- AC-5 covered by `test:integration` optimistic concurrency `409` (`currentVersion`) vs `404` tests
- AC-6 covered by `test:integration` finite coordinate/accuracy CHECK, out of order and +2h clock skew guard, and shift end clearing tests
- AC-7 covered by `test:integration` `1:N` `photo` + `pin` proof and unique `objectKey` tests
- AC-8 covered by `test:integration` `ON DELETE RESTRICT` and `locationRetentionDays = 30` tests plus Neon column and constraint inspection
- AC-9 covered by repeated `prisma:seed` runs, live `/v1/health`, `test:integration` `400`/`503` guard tests, and CI safe default `pnpm test`
