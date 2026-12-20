# 0002. DispatchX Data Model

**Date**: 2026-12-19
**Status**: Accepted

## Summary

DispatchX stores all operational data in PostgreSQL (managed on Neon) using 14 Prisma tables designed up front for one clean baseline migration. Every tenant table carries an `organizationId` column paired with composite foreign keys so the database physically blocks cross organization links. Deliveries support idempotent commands (retried actions run once), optimistic concurrency (stale edits cannot overwrite newer ones), and future multi stop or PIN proof extensions without breaking migrations. Coordinates use plain `DOUBLE PRECISION` latitude and longitude columns with finite range checks so Prisma queries stay simple while keeping a live driver position snapshot alongside append only location history.

## Requirements

**User stories**:
- As a dispatcher, I want every delivery, driver, vehicle, and event strictly isolated to my organization so another courier can never read or link to our data.
- As a driver working in low connectivity areas, I want retried status updates to be applied once and out of order GPS samples to never overwrite my newer position.
- As an engineer building later slices, I want one baseline schema covering auth tokens, invites, stops, proofs, location history, push tokens, and the realtime outbox so later slices land without breaking migrations.

**Acceptance criteria**:
- **AC-1**: All 14 baseline tables (`Organization`, `User`, `Membership`, `OrganizationInvite`, `RefreshToken`, `Vehicle`, `DriverProfile`, `Delivery`, `DeliveryStop`, `DeliveryEvent`, `DriverLocation`, `ProofOfDelivery`, `RealtimeOutbox`, `DevicePushToken`) exist in `apps/api/prisma/schema.prisma` with explicit `snake_case` `@@map`/`@map` names and explicit Prisma enum names, and apply cleanly in one PostgreSQL baseline migration against Neon with zero `prisma migrate dev` drift.
- **AC-2**: Every tenant owned table carries `organizationId` and `@@unique([organizationId, id])`, and every tenant to tenant foreign key uses `(organizationId, <fk>)` with `onUpdate: Restrict` and `onDelete: Restrict` so PostgreSQL rejects any cross organization reference at the database level.
- **AC-3**: A single `User` can hold `Membership` rows across multiple organizations (unique per `(organizationId, userId)`) with one role (`dispatcher`, `driver`, or `operations_manager`) per organization, with lowercase enforced on `User.email`, `OrganizationInvite.email`, and `Organization.slug`.
- **AC-4**: `DeliveryEvent` enforces idempotency via a native Prisma unique constraint `@@unique([organizationId, actorKey, idempotencyKey])` (where `actorKey` is `actorUserId` or `'system'`), catching `P2002` outside the rolled back transaction to return the existing event without mutating state and rejecting key reuse across a different `deliveryId` or `eventType` with `409 Conflict`.
- **AC-5**: `Delivery` carries a monotonic integer `version` column (default `0`) incremented on every state transition (dispatcher, driver, and system); conditional updates (`WHERE id AND organization_id AND version = expectedVersion`) distinguish missing or cross tenant rows (`404 NotFoundException`) from stale versions (`409 ConflictException` with `currentVersion` in `details`).
- **AC-6**: Geographic coordinates (`lat`, `lng`) are stored as `DOUBLE PRECISION` with finite database `CHECK` constraints (`-90 <= lat <= 90`, `-180 <= lng <= 180`, `accuracy_m >= 0 AND accuracy_m < 'Infinity'::float8`), `DriverLocation` history is append only with `CHECK ((source = 'simulated') = is_simulated)`, and `DriverProfile` holds a latest location snapshot updated only when `capturedAtDevice >= lastLocationCapturedAt` (and within +5 minutes of server time to block clock skew poisoning) and cleared whenever status leaves `on_shift`.
- **AC-7**: `ProofOfDelivery` has `1:N` cardinality per `Delivery` (`Delivery.proofs`) with `UNIQUE(organizationId, objectKey)`, `proofType` (`photo`, `pin`, `otp`), nullable `objectKey` and `recipientLabel`, and a `JSONB` `metadata` column so photo plus recipient name works in Slice 3 while PIN or OTP fits later without a breaking migration.
- **AC-8**: Operational records (`Vehicle`, `DriverProfile`, `Delivery`) are never hard deleted (they use status values and `deactivatedAt`, with `ON DELETE RESTRICT` on historical foreign keys), `Delivery` stores recipient label and address only (no phone or email), and `Organization.locationRetentionDays` defaults to `30` for batch retention cleanup by `receivedAtServer`.
- **AC-9**: `apps/api` exposes a thin tenant scoped Prisma access helper requiring `organizationId` on every query and transaction (passing a scoped wrapper into transactions and returning `503` when `DATABASE_URL` is unset), plus an idempotent `tsx` Prisma seed script populating the canonical Northstar Courier demo organization without overwriting mutated deliveries.

## Decision

**Chosen option**: Option 1: Full Baseline Relational Schema with Composite Tenant Foreign Keys, Plain Coordinates, and Live Driver Snapshot

Define all 14 operational and supporting tables in `apps/api/prisma/schema.prisma` with explicit `snake_case` SQL mappings for one baseline migration, enforce cross organization isolation in PostgreSQL using composite `(organizationId, id)` foreign keys with `Restrict` referential actions plus a thin tenant scoped Prisma helper, store coordinates as validated `DOUBLE PRECISION` columns, and pair an append only `DriverLocation` table with a guarded latest position snapshot on `DriverProfile`.

**Implementation skills**: `prisma-database-setup` (`prisma/skills`, `.agents/skills/prisma-database-setup/`) · `prisma-client-api` (`prisma/skills`, `.agents/skills/prisma-client-api/`) · `neon-postgres` (global skill)

## Feature design

### Naming and enum conventions

- **SQL identifiers**: Every Prisma model maps to a plural `snake_case` table via `@@map` (`organizations`, `users`, `memberships`, `organization_invites`, `refresh_tokens`, `vehicles`, `driver_profiles`, `deliveries`, `delivery_stops`, `delivery_events`, `driver_locations`, `proofs_of_delivery`, `realtime_outbox`, `device_push_tokens`), and every multi word camelCase field maps to `snake_case` via `@map` (e.g. `organizationId` → `organization_id`).
- **Explicit Prisma enums (15 total)**:
  - Shared with web and mobile in `@dispatchx/domain` (10 enums): `DeliveryStatus` (`queued`, `assigned`, `accepted`, `en_route`, `arrived`, `delivered`, `failed`, `exception`, `cancelled`), `UserRole` (`dispatcher`, `driver`, `operations_manager`), `Locale` (`en`, `ar`), `DeliveryPriority` (`low`, `normal`, `high`, `urgent`), `VehicleType` (`motorcycle`, `car`, `van`, `bicycle`, `other`), `DriverActiveStatus` (`available`, `on_shift`, `offline`, `inactive`), `StopType` (`pickup`, `dropoff`), `StopStatus` (`pending`, `arrived`, `completed`, `skipped`, `failed`), `ProofType` (`photo`, `pin`, `otp`), `LocationSource` (`simulated`, `foreground`, `background`).
  - API internal Prisma enums (5 enums): `MembershipStatus` (`active`, `suspended`), `VehicleActiveStatus` (`active`, `inactive`), `DeliveryEventSource` (`dispatcher`, `driver`, `system`), `OutboxAggregateType` (`delivery`, `driver`), `PushPlatform` (`android`, `ios`).

### Data model sketch

All primary keys are UUID (`@id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`). All timestamps are stored in UTC (`@db.Timestamptz(6)`). All 12 tenant owned tables include `organizationId String @db.Uuid` and `@@unique([organizationId, id])`. All tenant foreign keys use `onUpdate: Restrict` and `onDelete: Restrict`. For nullable composite foreign keys (`DriverProfile.vehicleId`, `Delivery.assignedDriverId`, `RefreshToken.replacedByTokenId`, `DeliveryEvent.actorUserId`), Prisma v6 updates must use unchecked scalar writes (`assignedDriverId: null`) rather than nested `disconnect`.

| Entity (`@@map`) | Key Fields (type, nullability) | Unique Constraints & Foreign Keys | Primary Indexes |
|---|---|---|---|
| `Organization` (`organizations`) | `id` (uuid PK), `name` (text req), `slug` (text req, lowercase), `defaultTimezone` (text req, default `'Africa/Cairo'`), `locationRetentionDays` (int req, default `30`), `createdAt`, `updatedAt` | `UNIQUE(slug)` | PK `id`, `slug` |
| `User` (`users`) | `id` (uuid PK), `email` (text req, lowercase), `displayName` (text req), `passwordHash` (text opt), `preferredLocale` (`Locale`, default `en`), `isActive` (bool, default `true`), `createdAt`, `updatedAt` | `UNIQUE(email)` | PK `id`, `email` |
| `Membership` (`memberships`) | `id` (uuid PK), `organizationId` (uuid req), `userId` (uuid req), `role` (`UserRole`), `status` (`MembershipStatus`, default `active`), `createdAt`, `updatedAt` | `UNIQUE(organizationId, userId)`, `UNIQUE(organizationId, id)`, FK `organizationId → Organization(id)`, FK `userId → User(id)` | `(organizationId, role, status)`, `(userId)` |
| `OrganizationInvite` (`organization_invites`) | `id` (uuid PK), `organizationId` (uuid req), `email` (text req, lowercase), `role` (`UserRole`), `tokenHash` (text req), `invitedByUserId` (uuid req), `expiresAt` (timestamptz req), `acceptedAt` (timestamptz opt), `revokedAt` (timestamptz opt), `createdAt` | `UNIQUE(tokenHash)`, `UNIQUE(organizationId, id)`, FK `organizationId → Organization(id)`, FK `(organizationId, invitedByUserId) → Membership(organizationId, userId)` | `(organizationId, email)`, `(organizationId, expiresAt)` |
| `RefreshToken` (`refresh_tokens`) | `id` (uuid PK), `userId` (uuid req), `organizationId` (uuid req), `tokenHash` (text req), `familyId` (uuid req), `deviceLabel` (text opt), `expiresAt` (timestamptz req), `revokedAt` (timestamptz opt), `replacedByTokenId` (uuid opt), `createdAt` | `UNIQUE(tokenHash)`, `UNIQUE(organizationId, id)`, FK `(organizationId, userId) → Membership(organizationId, userId)`, FK `(organizationId, replacedByTokenId) → RefreshToken(organizationId, id)` | `(familyId)`, `(organizationId, userId, revokedAt)` |
| `Vehicle` (`vehicles`) | `id` (uuid PK), `organizationId` (uuid req), `label` (text req), `type` (`VehicleType`), `plateNumber` (text opt), `activeStatus` (`VehicleActiveStatus`, default `active`), `deactivatedAt` (timestamptz opt), `createdAt`, `updatedAt` | `UNIQUE(organizationId, id)`, FK `organizationId → Organization(id)` | `(organizationId, activeStatus)` |
| `DriverProfile` (`driver_profiles`) | `id` (uuid PK), `organizationId` (uuid req), `userId` (uuid req), `vehicleId` (uuid opt), `activeStatus` (`DriverActiveStatus`, default `offline`), `deactivatedAt` (timestamptz opt), `locationConsentGrantedAt` (timestamptz opt), `lastLat` (double opt), `lastLng` (double opt), `lastAccuracyM` (double opt), `lastLocationCapturedAt` (timestamptz opt), `lastLocationReceivedAt` (timestamptz opt), `lastLocationIsSimulated` (bool, default `false`), `createdAt`, `updatedAt` | `UNIQUE(organizationId, id)`, `UNIQUE(organizationId, userId)`, FK `(organizationId, userId) → Membership(organizationId, userId)`, FK `(organizationId, vehicleId) → Vehicle(organizationId, id)` | `(organizationId, activeStatus)`, `(organizationId, lastLocationReceivedAt)` |
| `Delivery` (`deliveries`) | `id` (uuid PK), `organizationId` (uuid req), `referenceCode` (text req), `recipientLabel` (text req), `destinationAddress` (text req), `destinationLat` (double req), `destinationLng` (double req), `priority` (`DeliveryPriority`, default `normal`), `deliveryWindowStart` (timestamptz opt), `deliveryWindowEnd` (timestamptz opt), `status` (`DeliveryStatus`, default `queued`), `assignedDriverId` (uuid opt), `createdByUserId` (uuid req), `version` (int req, default `0`), `createdAt`, `updatedAt` | `UNIQUE(organizationId, id)`, `UNIQUE(organizationId, referenceCode)`, FK `organizationId → Organization(id)`, FK `(organizationId, assignedDriverId) → DriverProfile(organizationId, id)`, FK `(organizationId, createdByUserId) → Membership(organizationId, userId)` | `(organizationId, status, priority, createdAt)`, `(organizationId, assignedDriverId, status)` |
| `DeliveryStop` (`delivery_stops`) | `id` (uuid PK), `organizationId` (uuid req), `deliveryId` (uuid req), `sequence` (int req), `stopType` (`StopType`, default `dropoff`), `address` (text req), `lat` (double req), `lng` (double req), `instructions` (text opt), `status` (`StopStatus`, default `pending`), `completedAt` (timestamptz opt), `createdAt`, `updatedAt` | `UNIQUE(organizationId, id)`, `UNIQUE(organizationId, deliveryId, sequence)`, FK `(organizationId, deliveryId) → Delivery(organizationId, id)` | `(organizationId, deliveryId, sequence)` |
| `DeliveryEvent` (`delivery_events`) | `id` (uuid PK), `organizationId` (uuid req), `deliveryId` (uuid req), `actorUserId` (uuid opt), `actorKey` (text req, stores `actorUserId` or `'system'`), `eventType` (text req), `fromStatus` (`DeliveryStatus` opt), `toStatus` (`DeliveryStatus` req), `source` (`DeliveryEventSource`), `reason` (text opt), `occurredAtServer` (timestamptz req, default `now()`), `clientOccurredAt` (timestamptz opt), `idempotencyKey` (uuid req), `payload` (jsonb opt) | `UNIQUE(organizationId, id)`, `UNIQUE(organizationId, actorKey, idempotencyKey)`, FK `(organizationId, deliveryId) → Delivery(organizationId, id)`, FK `(organizationId, actorUserId) → Membership(organizationId, userId)` | `(organizationId, deliveryId, occurredAtServer)` |
| `DriverLocation` (`driver_locations`) | `id` (uuid PK), `organizationId` (uuid req), `driverProfileId` (uuid req), `lat` (double req), `lng` (double req), `accuracyM` (double req), `heading` (double opt), `speed` (double opt), `capturedAtDevice` (timestamptz req), `receivedAtServer` (timestamptz req, default `now()`), `isSimulated` (bool req, default `false`), `source` (`LocationSource`) | `UNIQUE(organizationId, id)`, FK `(organizationId, driverProfileId) → DriverProfile(organizationId, id)` | `(organizationId, driverProfileId, receivedAtServer DESC)`, `(organizationId, receivedAtServer)` |
| `ProofOfDelivery` (`proofs_of_delivery`) | `id` (uuid PK), `organizationId` (uuid req), `deliveryId` (uuid req), `uploadedByUserId` (uuid req), `proofType` (`ProofType`, default `photo`), `objectKey` (text opt), `contentType` (text opt), `sizeBytes` (int opt), `recipientLabel` (text opt), `metadata` (jsonb opt), `capturedAt` (timestamptz req), `createdAt` (timestamptz req, default `now()`) | `UNIQUE(organizationId, id)`, `UNIQUE(organizationId, objectKey)`, FK `(organizationId, deliveryId) → Delivery(organizationId, id)`, FK `(organizationId, uploadedByUserId) → Membership(organizationId, userId)` | `(organizationId, deliveryId)` |
| `RealtimeOutbox` (`realtime_outbox`) | `id` (uuid PK), `sequence` (bigint autoincrement req), `organizationId` (uuid req), `eventType` (text req), `aggregateType` (`OutboxAggregateType`), `aggregateId` (uuid req), `payload` (jsonb req), `createdAt` (timestamptz req, default `now()`), `publishedAt` (timestamptz opt) | `UNIQUE(organizationId, id)`, `UNIQUE(sequence)`, FK `organizationId → Organization(id)` | `(publishedAt, sequence)`, `(organizationId, sequence)` |
| `DevicePushToken` (`device_push_tokens`) | `id` (uuid PK), `organizationId` (uuid req), `userId` (uuid req), `platform` (`PushPlatform`), `token` (text req), `isActive` (bool req, default `true`), `lastSeenAt` (timestamptz req, default `now()`), `revokedAt` (timestamptz opt), `createdAt`, `updatedAt` | `UNIQUE(organizationId, id)`, `UNIQUE(organizationId, token)`, FK `(organizationId, userId) → Membership(organizationId, userId)` | `(organizationId, userId, isActive)` |

**Database CHECK constraints** (appended to the baseline migration SQL; Prisma v6 ignores `CHECK` constraints during diffing so future `prisma migrate dev` runs stay drift free, while all unique constraints and indexes live natively in `schema.prisma`):
- `organizations`: `CHECK (slug = lower(slug))`, `CHECK (location_retention_days >= 1 AND location_retention_days <= 365)`
- `users`: `CHECK (email = lower(email))`
- `organization_invites`: `CHECK (email = lower(email))`
- `deliveries`: `CHECK (destination_lat BETWEEN -90 AND 90 AND destination_lng BETWEEN -180 AND 180)`, `CHECK (version >= 0)`, `CHECK (delivery_window_end IS NULL OR delivery_window_start IS NULL OR delivery_window_end >= delivery_window_start)`
- `delivery_stops`: `CHECK (sequence >= 1)`, `CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)`
- `delivery_events`: `CHECK ((source = 'system') = (actor_user_id IS NULL))`, `CHECK ((actor_user_id IS NULL AND actor_key = 'system') OR (actor_user_id IS NOT NULL AND actor_key = actor_user_id::text))`
- `driver_profiles`: `CHECK (last_lat IS NULL OR last_lat BETWEEN -90 AND 90)`, `CHECK (last_lng IS NULL OR last_lng BETWEEN -180 AND 180)`, `CHECK (last_accuracy_m IS NULL OR (last_accuracy_m >= 0 AND last_accuracy_m < 'Infinity'::float8))`
- `driver_locations`: `CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)`, `CHECK (accuracy_m >= 0 AND accuracy_m < 'Infinity'::float8)`, `CHECK (heading IS NULL OR (heading >= 0 AND heading <= 360))`, `CHECK (speed IS NULL OR (speed >= 0 AND speed < 'Infinity'::float8))`, `CHECK ((source = 'simulated') = is_simulated)`
- `proofs_of_delivery`: `CHECK (size_bytes IS NULL OR size_bytes > 0)`

**State transitions**:
The `DeliveryStatus` Prisma enum mirrors `DELIVERY_STATUSES` in `@dispatchx/domain` (`queued`, `assigned`, `accepted`, `en_route`, `arrived`, `delivered`, `failed`, `exception`, `cancelled`). Legal transitions, actor rules, and recovery paths are defined in Feature 4 (Delivery state machine). This data model guarantees the atomic storage primitives Feature 4 relies on (`Delivery.version` optimistic lock, append only `DeliveryEvent`, and transactional `RealtimeOutbox` write).

### Data access surface (internal API)

This foundation feature exposes internal NestJS data access primitives and CLI commands rather than public HTTP endpoints (REST endpoints land in Slice 1). `PrismaService.forOrganization` is implemented as a thin typed wrapper (not per request `$extends`) that binds `organizationId` and composite `(organizationId, id)` keys cleanly.

| Surface | Signature / Command | Key Inputs | Key Outputs | Auth / Scope | Key Errors |
|---|---|---|---|---|---|
| `PrismaService.forOrganization` | `forOrganization(organizationId: string)` | `organizationId: UUID` (req) | Thin `TenantPrismaClient` binding `organizationId` on tenant queries and transactions | Requires valid UUID from authenticated tenant context | `BadRequestException` (400) if malformed UUID; `ServiceUnavailableException` (503) if `DATABASE_URL` unset |
| `PrismaService.runTenantTransaction` | `runTenantTransaction(organizationId, fn)` | `organizationId: UUID`, callback `(tenantTx: TenantPrismaClient) => Promise<T>` | Commit result `T` (atomic state change + `DeliveryEvent` + `RealtimeOutbox`) | Passes scoped `TenantPrismaClient` (never raw `TransactionClient`) | Rolls back on error; preserves Prisma `P2002` / `P2003` metadata for caller helpers before mapping unhandled `P2002` to `409` and `P2003` to `400` |
| `applyVersionedDeliveryUpdate` | `applyVersionedDeliveryUpdate(tenantTx, params)` | `deliveryId`, `expectedVersion?: number`, `updateData` | Updated `Delivery` row (`version + 1` via `updateManyAndReturn`) | Tenant scoped | `404 NotFoundException` if delivery missing in org; `409 ConflictException` (with `{ currentVersion }` in `details`) if `expectedVersion` is stale |
| `recordIdempotentDeliveryCommand` | `recordIdempotentDeliveryCommand(organizationId, params, work)` | `deliveryId`, `actorUserId: string \| null`, `idempotencyKey`, `eventType`, transactional `work` | `{ delivery, event, replayed: boolean }` | Tenant scoped | Catches `P2002` on `(organizationId, actorKey, idempotencyKey)` *outside* `$transaction` (avoiding Postgres `25P02` aborted transaction), re reads existing event and delivery; throws `409 ConflictException` if key was reused for a different `deliveryId` or `eventType` |
| `recordDriverLocation` | `recordDriverLocation(tenantTx, sample)` | `driverProfileId`, `lat`, `lng`, `accuracyM`, `heading?`, `speed?`, `capturedAtDevice`, `isSimulated`, `source` | `{ location: DriverLocation, snapshotUpdated: boolean }` | Tenant scoped | Rejects invalid coordinates (`CHECK`); inserts history always; updates `DriverProfile.last*` only when `capturedAtDevice >= lastLocationCapturedAt` (or null) AND `capturedAtDevice <= receivedAtServer + 5 min` |
| `setDriverShiftStatus` | `setDriverShiftStatus(tenantTx, params)` | `driverProfileId`, `activeStatus: DriverActiveStatus` | Updated `DriverProfile` | Tenant scoped | When `activeStatus !== 'on_shift'`, clears `lastLat`, `lastLng`, `lastAccuracyM`, `lastLocationCapturedAt`, `lastLocationReceivedAt` to `null` and `lastLocationIsSimulated` to `false` |
| Baseline migration | `pnpm --filter @dispatchx/api prisma:migrate:dev` | `DIRECT_URL` (Neon direct connection) | Applies baseline migration SQL and regenerates Prisma Client | Dev / CI only | Fails fast if `DIRECT_URL` missing or schema invalid |
| Northstar Courier seed | `pnpm --filter @dispatchx/api prisma:seed` (via `tsx`) | `DATABASE_URL` | Idempotent upsert of Northstar Courier (`northstar-courier`), 4 users (`passwordHash: null` until Feature 5), 2 drivers, 2 vehicles, 3 deliveries (`queued`, `assigned`, `en_route`) with stops and initial events | Dev / demo only | Idempotent on repeated runs (`update: {}` on `Delivery` so mutated demo rows never desync from `DeliveryEvent`) |
| DB integration tests | `pnpm --filter @dispatchx/api test:integration` | `DATABASE_URL`, `DIRECT_URL` | Runs `apps/api/src/prisma/data-model.integration.test.ts` against Neon test branch | Local / Neon CI branch | Kept separate from unit `pnpm test` so default CI without DB secrets stays green |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Tenant scoped query or write | `organizationId` filter and composite FK value | Authenticated request context (`organizationId` param passed into `forOrganization(organizationId)`, populated by Feature 5 JWT guard) |
| Delivery creation / state change | `occurredAtServer` (UTC timestamp) | PostgreSQL `now()` default on `DeliveryEvent.occurredAtServer` (never trusted from client device clock) |
| Delivery creation / state change | `idempotencyKey` and `actorKey` | `CommandEnvelope.commandId` (`packages/contracts`) or server generated UUID for `system` events; `actorKey` derived as `actorUserId ?? 'system'` |
| Delivery update (all transitions) | `expectedVersion`, incremented `version`, and `currentVersion` on conflict | `CommandEnvelope.expectedVersion` input (optional on driver/system transitions, required on dispatcher edits); DB increments `version + 1` on every transition; `currentVersion` read from `Delivery.version` on `409 Conflict` |
| Driver live map snapshot | `lastLat`, `lastLng`, `lastAccuracyM`, `lastLocationCapturedAt`, `lastLocationReceivedAt`, `lastLocationIsSimulated` | Written on `DriverProfile` from incoming GPS sample only when `capturedAtDevice >= lastLocationCapturedAt` (or null) and `capturedAtDevice <= receivedAtServer + 5 minutes`; `lastLocationReceivedAt` from server `now()`; cleared (`null` / `false`) by `setDriverShiftStatus` when leaving `on_shift` |
| Location history retention cutoff | `retentionCutoffUtc` | Derived as `now() - (Organization.locationRetentionDays * interval '1 day')`, compared against `DriverLocation.receivedAtServer` |
| Northstar Courier demo seed | Canonical org slug, emails, vehicles, and 3 Cairo deliveries | Deterministic constants in `apps/api/prisma/seed.ts`: org slug `northstar-courier`, emails `dispatcher@northstar.demo`, `manager@northstar.demo`, `driver1@northstar.demo`, `driver2@northstar.demo` (`passwordHash: null` until Feature 5), 2 vehicles, and 3 deliveries (`NS-1001` `queued`, `NS-1002` `assigned`, `NS-1003` `en_route`) |

### Key invariants

- **Zero cross tenant references**: All 12 tenant tables carry `organizationId` and `@@unique([organizationId, id])`, and every tenant FK uses `(organizationId, parentId)` with `onUpdate: Restrict` and `onDelete: Restrict`. Even a buggy query cannot attach Driver A from Org 1 to Delivery B in Org 2.
- **Transaction safe idempotent replay**: `recordIdempotentDeliveryCommand` runs the state change, `DeliveryEvent` insert, and `RealtimeOutbox` insert inside one `$transaction`. On a `P2002` hit on `(organizationId, actorKey, idempotencyKey)`, PostgreSQL rolls back the aborted transaction (`25P02` avoided), and the outer handler fetches the existing `DeliveryEvent` and `Delivery` on a fresh read, returning them if `(deliveryId, eventType)` match or throwing `409 Conflict` if the key was reused for a different command.
- **Atomic optimistic concurrency on every write**: Every delivery mutation increments `version + 1` via `updateManyAndReturn`. When `expectedVersion` is provided, matching 0 rows triggers an existence check to return `404 NotFoundException` (missing or wrong org) vs `409 ConflictException` with `currentVersion`.
- **Append only audit and history**: `DeliveryEvent`, `DriverLocation`, and `RealtimeOutbox` are append only (except batch retention deletes on `DriverLocation` older than `Organization.locationRetentionDays` and setting `RealtimeOutbox.publishedAt`).
- **No hard deletes on core records**: `Vehicle`, `DriverProfile`, and `Delivery` use status enums and `deactivatedAt` with `ON DELETE RESTRICT` foreign keys so audit timelines never lose references.
- **Monotonic and skew guarded live GPS snapshot**: `DriverLocation` records every valid sample, while `DriverProfile.last*` updates only when `capturedAtDevice` is not older than `lastLocationCapturedAt` and not more than 5 minutes ahead of `receivedAtServer`, and clears whenever `activeStatus` leaves `on_shift`.
- **UTC and lowercase hygiene**: All timestamps use `TIMESTAMPTZ`; `Organization.slug`, `User.email`, and `OrganizationInvite.email` are enforced lowercase at the database layer.

### Security model

- **Tenant boundary**: Enforced at two layers: PostgreSQL composite foreign keys prevent cross organization writes at rest, and `PrismaService.forOrganization(organizationId)` (returning a thin `TenantPrismaClient`) enforces tenant filtering in application code and inside transactions. Any raw SQL query must go through a wrapper requiring `organizationId` as an explicit parameter.
- **PII minimization**: `Delivery` stores `recipientLabel` and `destinationAddress` only (no recipient phone or email in MVP). `User.passwordHash`, `RefreshToken.tokenHash`, and `OrganizationInvite.tokenHash` store hashes only, never plaintext secrets.
- **Location privacy**: Precise coordinates live in `DriverLocation` and `DriverProfile.last*`. Access to precise location columns is restricted at the API and socket layer (Features 5, 11, and 18) to authorized dispatchers and operations managers within the same organization, and `DriverProfile.last*` is cleared when a driver ends their shift.
- **Auditability**: Every delivery state change writes a `DeliveryEvent` with `actorUserId`, `actorKey`, `source`, `occurredAtServer`, `reason`, and `idempotencyKey` inside the same database transaction as the `Delivery` update.

### Configuration required

No new environment variables are required beyond `DATABASE_URL` (pooled Neon URL) and `DIRECT_URL` (direct Neon URL) already established in Spec 0001 and `apps/api/src/config/env.ts`. `tsx` is added as a devDependency in `apps/api/package.json` to run `prisma/seed.ts`.

### Critical test scenarios

- **Happy path (migration, drift check & seed)**: Baseline migration applies cleanly to a Neon branch with zero schema drift, and `prisma:seed` runs twice idempotently without overwriting mutated deliveries, verifies **AC-1**, **AC-9**.
- **Tenant isolation (composite FK enforcement)**: Attempting to assign a `DriverProfile` from Organization B to a `Delivery` in Organization A, or linking a `RefreshToken` or `DeliveryEvent` across orgs, fails at the PostgreSQL foreign key layer even if application checks are bypassed, verifies **AC-2**.
- **Multi org membership & lowercase checks**: One `User` holds a `dispatcher` membership in Organization A and a `driver` membership in Organization B, duplicate membership in Organization A fails with `P2002`, and uppercase email or slug fails the `CHECK` constraint, verifies **AC-3**.
- **Idempotency replay & mismatch rejection**: Retrying the same `(organizationId, actorKey, idempotencyKey)` (both for a real user and for `system`) rolls back cleanly, returns the original `DeliveryEvent` without mutating `Delivery`, and throws `409 Conflict` if reused for a different `deliveryId` or `eventType`, verifies **AC-4**.
- **Optimistic concurrency (`404` vs `409`)**: Starting from `Delivery.version = 0`, two concurrent updates result in one succeeding (`version = 1`) and the second throwing `409 Conflict` with `currentVersion: 1`; updating a missing or cross org delivery throws `404 NotFoundException`, verifies **AC-5**.
- **Coordinate validation, clock skew, out of order GPS & shift end**: Submitting `lat = 95`, `accuracyM = NaN`, or `source = 'simulated'` with `isSimulated = false` fails `CHECK` constraints; an older `capturedAtDevice` or a +2 hour future skewed sample inserts into `DriverLocation` without overwriting `DriverProfile.last*`; calling `setDriverShiftStatus('offline')` clears `DriverProfile.last*` and resets `lastLocationIsSimulated` to `false`, verifies **AC-6**.
- **Extensible proof & non destructive lifecycle**: Inserting both a `photo` proof (with unique `objectKey`) and a future `pin` proof (with `objectKey = null` and `metadata` JSON) succeeds; attempting to hard delete a `DriverProfile` or `Vehicle` referenced by a `Delivery` is blocked by `ON DELETE RESTRICT`; `Organization.locationRetentionDays` defaults to `30`, verifies **AC-7**, **AC-8**.

## Build plan

Ordered for DispatchX's **Tracer Bullet** approach: align shared domain enums first, stand up the complete baseline Prisma schema and migration so Neon and generated types work end to end with zero drift, then add the tenant scoped persistence helpers, then wire the deterministic Northstar Courier seed and DB integration tests before Feature 4 (Delivery state machine) and Slice 1 begin.

1. Export the 10 shared client facing domain enums (`DeliveryStatus`, `UserRole`, `Locale`, `DeliveryPriority`, `VehicleType`, `DriverActiveStatus`, `StopType`, `StopStatus`, `ProofType`, `LocationSource`) in `packages/domain`, satisfies **AC-1**, **AC-3**, **AC-6**, **AC-7**.
2. Author the 14 model Prisma schema (`apps/api/prisma/schema.prisma`) with explicit `snake_case` `@@map`/`@map` names, 15 named enums, UUID primary keys, composite `(organizationId, id)` unique keys and composite `Restrict` foreign keys, `DeliveryEvent.actorKey`, `ProofOfDelivery` `1:N` with unique `objectKey`, plain `DOUBLE PRECISION` coordinates, and native Prisma indexes, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-7**, **AC-8**.
3. Generate the baseline Prisma migration, append the PostgreSQL `CHECK` constraints (lowercase `slug`/`email`, finite coordinate and accuracy bounds, `version >= 0`, `sequence >= 1`, system `actorKey` consistency, `simulated` flag consistency, retention bounds, delivery window ordering), apply to Neon, verify zero migration drift, and regenerate Prisma Client, satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-8**.
4. Extend `apps/api/src/prisma/` with the thin `TenantPrismaClient` wrapper (`forOrganization`, `runTenantTransaction`, `503` when `DATABASE_URL` unset), `applyVersionedDeliveryUpdate` (`updateManyAndReturn`, `404` vs `409` with `currentVersion`), `recordIdempotentDeliveryCommand` (outer `P2002` rollback and replay plus mismatch `409`), `recordDriverLocation` (monotonic + 5 minute future skew guard), and `setDriverShiftStatus` (shift end snapshot clearing), satisfies **AC-2**, **AC-4**, **AC-5**, **AC-6**, **AC-9**.
5. Add `tsx` devDependency, implement the idempotent Northstar Courier seed script (`apps/api/prisma/seed.ts`, `update: {}` on deliveries, `passwordHash: null` until Feature 5), and wire `prisma:seed` and `test:integration` scripts in `apps/api/package.json`, satisfies **AC-9**.
6. Write PostgreSQL integration tests (`apps/api/src/prisma/data-model.integration.test.ts`) verifying all 7 critical test scenarios against a Neon branch while keeping default unit `pnpm test` independent of database secrets, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**.

## Consequences

**Positive**:
- Cross organization data leaks via miswired foreign keys are physically impossible at the PostgreSQL layer, not merely hoped for in application code.
- Keeping all unique constraints and indexes natively in `schema.prisma` (using `actorKey` on `DeliveryEvent`) prevents Prisma `migrate dev` shadow database drift across all future slices.
- Landing all 14 tables in one baseline migration avoids painful table rewrites when Auth (Feature 5), Proof of Delivery (Slice 3), Invites (Slice 5), Realtime (Slice 6), Location (Slices 7 to 12), and Push (Slice 13) arrive.
- Keeping a skew guarded latest location snapshot on `DriverProfile` makes live dispatcher board queries a single indexed read instead of scanning `DriverLocation` history.

**Negative / tradeoffs**:
- Composite foreign keys (`(organizationId, parentId)`) make Prisma `@relation` annotations more verbose and require unchecked scalar writes (`assignedDriverId: null`) when clearing optional links in Prisma v6.
- `DriverProfile` latest location snapshot introduces intentional denormalization that must stay guarded through `recordDriverLocation` and `setDriverShiftStatus`.
- Raw SQL `CHECK` constraints live in the baseline migration SQL outside `schema.prisma` syntax and must be preserved if migrations are ever squashed.
- Plain `lat`/`lng` columns cannot run complex polygon geofencing natively without adding PostGIS later.

**Neutral**:
- `User` is global (not tenant owned) while `Membership` binds a user to an organization; every authenticated request resolves both `userId` and active `organizationId` from the session token (Feature 5).
- Seeded demo users start with `passwordHash: null` in Feature 3 so `argon2` stays scoped to Feature 5 (Auth), which will populate dev seed passwords when login lands.

## Follow-up

- [ ] Provision or confirm a Neon dev/test branch with `DATABASE_URL` and `DIRECT_URL` configured in `apps/api/.env` before running the baseline migration and `test:integration`.
- [ ] Feature 4 (Delivery state machine) will enforce legal `Delivery.status` transitions and actor permissions on top of `applyVersionedDeliveryUpdate` and `recordIdempotentDeliveryCommand`.
- [ ] Feature 5 (Auth, organizations & roles) will install `argon2`, populate demo user password hashes in `prisma/seed.ts`, wire `RefreshToken` family rotation, and provide the NestJS guard supplying `organizationId` to `PrismaService.forOrganization`.
- [ ] Slice 11 (Location consent, privacy & retention) will implement the scheduled batch delete job purging `DriverLocation` rows older than `Organization.locationRetentionDays` by `receivedAtServer`.
- [ ] Revisit adding PostGIS only if a future requirement demands polygon geofencing or high volume nearest driver spatial searches across thousands of drivers.

## Rationale

Reasoning, options considered, and schema tradeoffs: see [rationale.md](rationale.md).
