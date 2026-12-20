# Rationale: 0002. DispatchX Data Model

## Context

> ⚠️ Premise note: Two subtle traps sit inside this schema design and deserve upfront discipline. First, **composite foreign keys in Prisma** require every tenant table to declare `@@unique([organizationId, id])` and every nullable composite link (`vehicleId`, `assignedDriverId`, `replacedByTokenId`, `actorUserId`) to use unchecked scalar writes (`assignedDriverId: null`) instead of Prisma's nested `disconnect`. Keep the composite keys anyway, because a single missing `where` clause should never be able to link two organizations. Second, **denormalizing latest driver position onto `DriverProfile`** can silently regress to stale or future skewed coordinates if any code path updates it unconditionally. All location and shift writes must go through `recordDriverLocation` and `setDriverShiftStatus`.

DispatchX is a multi tenant logistics platform starting with a local Cairo courier (Northstar Courier) while staying structurally ready to become a real product. Correctness under real world failure modes is the core requirement: multiple organizations sharing one Neon PostgreSQL database, dispatchers editing the same delivery concurrently, drivers submitting retried status commands after losing mobile signal, and GPS samples arriving late or with skewed device clocks.

Several forces shape the database design:
- **Zero shortcut tenant isolation**: Retrofitting `organizationId` and tenant boundaries after building features is error prone and expensive. The database itself should make cross organization links impossible.
- **Offline and retry resilience**: Mobile clients persist commands locally and retry on reconnect. Duplicate commands (including automated system events) must be safe to replay without corrupting delivery state, tripping PostgreSQL's `25P02` aborted transaction state, or double counting metrics.
- **Tracer Bullet velocity without breaking rewrites**: Slices 1 through 14 layer auth, proof of delivery, invites, realtime rooms, live maps, location retention, and push notifications on top of the same core entities. Designing the full 14 table baseline now lets every slice add behavior without destructive schema migrations.
- **Prisma v6 ergonomics on Neon**: Prisma excels at typed CRUD and declarative migrations, while raw PostgreSQL features like `PostGIS`, raw custom indexes (`NULLS NOT DISTINCT` / partial indexes), or per transaction Row Level Security (`SET LOCAL`) add migration drift or PgBouncer pooling friction.

Without settling tenant enforcement, idempotency scope, concurrency control, geospatial storage, and retention rules now, Feature 4 (Delivery state machine) and Slice 1 would risk building on assumptions that force a schema rewrite later.

## Options considered

### Option 1: Full Baseline Relational Schema with Composite Tenant Foreign Keys, Plain Coordinates, and Live Driver Snapshot

Define all 14 operational and supporting tables in one baseline migration with explicit `snake_case` SQL mappings, enforce cross organization boundaries in PostgreSQL with composite `(organizationId, id)` foreign keys plus a thin tenant scoped Prisma wrapper, store coordinates as finite `DOUBLE PRECISION` columns, keep all unique constraints and indexes native in `schema.prisma` (using `actorKey` on `DeliveryEvent` to avoid raw index drift), and pair an append only `DriverLocation` history table with a skew guarded latest position snapshot on `DriverProfile`.

**Pros**:
- PostgreSQL physically rejects cross organization foreign key links even if an application query misses a filter, with zero PgBouncer transaction pooling issues.
- Keeping every index and unique constraint native in `schema.prisma` prevents `prisma migrate dev` shadow database drift across all future slices.
- Plain `DOUBLE PRECISION` `lat` and `lng` columns with finite SQL `CHECK` constraints work natively with Prisma v6 typed queries and easily handle Cairo scale bounding box queries.
- All 14 tables land in one baseline migration, so Auth, Invites, Proof of Delivery, Realtime, Location, and Push slices build without breaking schema changes.
- Live map queries read `DriverProfile` directly instead of scanning `DriverLocation` history, while history remains append only and easy to purge by `receivedAtServer`.

**Cons**:
- Composite foreign keys add verbosity to Prisma `@relation` declarations and require unchecked scalar writes when clearing optional links.
- Keeping a live location snapshot on `DriverProfile` requires disciplined updates through guarded helpers to prevent out of order or future skewed GPS samples from poisoning the live marker.
- Raw SQL `CHECK` constraints live in the baseline migration SQL outside `schema.prisma` syntax.

### Option 2: Minimal Slice 1 Schema with Application Only Tenant Filtering

Create only the 6 tables needed for Slice 1 (`Organization`, `User`, `Membership`, `DriverProfile`, `Delivery`, `DeliveryEvent`) using standard single column foreign keys, rely solely on application code to filter by `organizationId`, and add later tables in separate migrations per slice.

**Pros**:
- Smallest initial `schema.prisma` file and simplest Prisma `@relation` syntax.
- Delays thinking about invites, refresh tokens, push tokens, and proof storage until their slices begin.

**Cons**:
- Single column foreign keys allow a single application bug to attach a driver or proof from one organization to a delivery in another organization.
- Splitting foundational entities across 6+ migrations increases the risk of breaking changes when `DeliveryStop`, `ProofOfDelivery`, and `DriverLocation` arrive.
- Reading live driver positions from an uncached history table gets slower as GPS samples accumulate.

### Option 3: PostGIS Spatial Schema with PostgreSQL Row Level Security (RLS)

Enable the PostGIS extension on Neon using `geography(Point, 4326)` columns with GIST spatial indexes, and enforce tenant isolation via PostgreSQL RLS policies driven by a per transaction `SET LOCAL app.organization_id` session variable.

**Pros**:
- Native spatial distance, radius, and polygon geofencing queries inside PostgreSQL.
- RLS enforces read and write tenant isolation inside Postgres even on ad hoc raw SQL reads.

**Cons**:
- Prisma v6 treats PostGIS `geography` columns as `Unsupported(...)`, forcing raw SQL for every delivery, stop, and driver location write and read, which undermines typed Prisma queries and `nestjs-zod` flow.
- RLS with Neon PgBouncer transaction pooling requires wrapping every single database call in an explicit transaction that executes `SET LOCAL`, adding latency, boilerplate, and subtle pool leakage risks if a query runs outside the wrapper.
- Overbuilt for a compact Cairo courier where bounding box math on `DOUBLE PRECISION` columns is already fast and exact.

## Rationale

Option 1 best satisfies the forces in Context. DispatchX requires production grade tenant isolation without slowing down a solo engineer building across web, mobile, and NestJS. Composite `(organizationId, id)` foreign keys with `Restrict` referential actions give database enforced cross organization integrity that works seamlessly with Neon PgBouncer pooling and Prisma v6, avoiding both the silent leak risk of application only filtering (Option 2) and the per query transaction overhead of PostgreSQL RLS (Option 3).

Choosing plain `DOUBLE PRECISION` coordinates with finite database `CHECK` constraints over PostGIS (Option 3) keeps every `Delivery`, `DeliveryStop`, and `DriverLocation` operation fully typed in Prisma while still leaving a clean migration path if polygon geofencing is ever needed later. Likewise, using a non null `actorKey` column on `DeliveryEvent` (`actorUserId` or `'system'`) gives native Prisma unique selectors and closes the SQL null idempotency trap without introducing raw SQL indexes that cause `prisma migrate dev` drift. Catching `P2002` outside `$transaction` prevents PostgreSQL's `25P02` aborted transaction trap during offline retries, and incrementing `Delivery.version` on every transition (dispatcher, driver, and system) ensures a stale dispatcher edit can never overwrite a completed delivery.
