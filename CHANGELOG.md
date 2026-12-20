# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Shared domain enum constants and types in `@dispatchx/domain` (`Locale`, `DeliveryPriority`, `VehicleType`, `DriverActiveStatus`, `StopType`, `StopStatus`, `ProofType`, `LocationSource`) alongside `DeliveryStatus` and `UserRole` (see spec 0002).
- Baseline 14 table PostgreSQL schema and Prisma migration in `@dispatchx/api` covering organizations, users, multi organization memberships, invites, refresh tokens, vehicles, driver profiles, deliveries, stops, delivery events, driver location history, extensible proof of delivery, realtime outbox, and device push tokens (see spec 0002).
- Database level `CHECK` constraints enforcing lowercase organization slugs and emails, finite latitude/longitude/accuracy/speed bounds, positive stop sequences, non negative delivery versions, system `actor_key` consistency, and honest simulated location flags (see spec 0002).
- Tenant scoped `PrismaService` (`forOrganization`, `runTenantTransaction`) and persistence helpers (`applyVersionedDeliveryUpdate`, `recordIdempotentDeliveryCommand`, `recordDriverLocation`, `setDriverShiftStatus`) in `apps/api/src/prisma/` (see spec 0002).
- Idempotent Northstar Courier demo seed (`pnpm --filter @dispatchx/api prisma:seed`) and live PostgreSQL integration test suite (`pnpm --filter @dispatchx/api test:integration`) separated from offline CI unit tests (see spec 0002).
- Pure, zero dependency delivery state machine in `@dispatchx/domain` (`evaluateDeliveryTransition`, `getAllowedActions`, `isTerminalStatus`, `isValidReasonCodeForAction`) covering all 11 named operational actions (`assign`, `reassign`, `unassign`, `accept`, `start_route`, `arrive`, `deliver`, `fail`, `report_exception`, `requeue`, `cancel`), categorized bilingual reason codes, strict step by step driver progression, terminal state locks (`delivered`, `cancelled`), and fail closed proof policy (`requireProof: true` by default) (see spec 0003).
- Shared Zod v3 delivery transition and enum schemas (`DeliveryStatusSchema`, `DeliveryActionSchema`, `DeliveryReasonCodeSchema`, `TransitionRejectionCodeSchema`, `TransitionRejectionCategorySchema`, `DeliveryTransitionCommandSchema`) in `@dispatchx/contracts` aligned to `@dispatchx/domain` tuple constants, alongside exhaustive Vitest suites across both packages (see spec 0003).

### Security
- Enforced cross organization isolation at the PostgreSQL layer using composite `(organization_id, id)` unique keys and `ON UPDATE RESTRICT` / `ON DELETE RESTRICT` composite foreign keys across all 12 tenant owned tables, preventing cross tenant references and accidental hard deletes of core operational records (see spec 0002).
- Enforced deterministic state machine authorization and ownership precedence (`role` → `ownership` → `terminal` → `status` → `guards`) in `@dispatchx/domain`, blocking read only `operations_manager` and interactive `system` actors with `FORBIDDEN_ROLE`, preventing unrelated drivers from probing terminal delivery status (`NOT_ASSIGNED_DRIVER`), and omitting driver or recipient identifiers from rejection `details` (see spec 0003).
