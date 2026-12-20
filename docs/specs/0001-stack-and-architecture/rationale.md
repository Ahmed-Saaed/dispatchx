# Rationale: 0001. DispatchX Stack and Architecture

## Context

> ⚠️ Premise note: Two choices in this stack carry real operational risk if underestimated. First, **self hosted auth in NestJS** is easy to get subtly wrong (refresh token reuse, session fixation, weak hashing, socket auth drift); mitigate this by using proven libraries (`argon2`, `jose` or `@nestjs/jwt`, rotating hashed refresh tokens in Postgres) and enforcing `· GA` review on Feature 5 rather than rolling custom crypto. Second, **Android background tracking and Cairo OSM geocoding** cannot be assumed to work reliably from docs alone; both must be validated with real evidence (a physical Android phone test report in Slice 12, and a real Cairo address spike before Slice 7).

DispatchX is a logistics and fleet operations platform for a small local courier in a compact Cairo urban area (the Northstar Courier demo story). It has two distinct surfaces: a responsive web dashboard for dispatchers and operations managers, and an Android first mobile app for field drivers. The project serves two goals at once: a portfolio demonstration with honest engineering depth, and a clean foundation that can evolve into a real product without rewriting tenant isolation, state transitions, or offline handling.

Key forces shaping the architecture:
- **Correctness over visual flash**: Server authoritative state, strict organization (tenant) isolation, explicit delivery state machine, idempotent commands, and UTC server timestamps are non negotiable (basis: `AGENTS.md`).
- **Offline resilience on mobile**: Drivers lose connectivity in the field. Critical status commands must persist locally in SQLite and survive app restarts and process death, then sync cleanly with explicit conflict handling (basis: `OFFLINE_BACKGROUND.md`).
- **Two surfaces, one solo engineer**: Building web, mobile, and backend with one developer means shared language, shared contracts, and low operational overhead matter far more than chasing microservice scale.
- **Bilingual from Slice 1**: English and Arabic with right to left layout must be built into both apps from the start.
- **Budget and vendor lock in**: Portfolio budget favors free tiers, scale to zero databases, zero egress object storage, and open source map rendering behind adapters.
- **Stateful realtime**: Persistent WebSocket connections for tenant scoped operational rooms rule out purely stateless serverless API hosting.

Not deciding the stack and adapter boundaries upfront would stall scaffolding, risk incompatible Expo/monorepo setups, and allow provider SDKs (maps, storage, auth) to leak into domain logic.

## Options considered

### Option 1: TypeScript Monorepo with NestJS Modular Monolith, React + Vite Web, Expo Development Build Mobile, and Neon PostgreSQL

One pnpm + Turborepo repository holding a NestJS API, React + Vite SPA dashboard, Expo Development Build mobile app, and shared TypeScript packages (`domain`, `contracts`, `i18n`). PostgreSQL runs on Neon via Prisma; Socket.IO handles realtime rooms; Cloudflare R2 stores proof photos behind an S3 adapter; MapLibre + OpenRouteService + Nominatim/Photon sit behind map/routing/geocoding adapters; Redis + BullMQ are added only when realtime scaling and push arrive.

**Pros**:
- Single language (TypeScript strict) and shared packages keep the delivery state machine and zod command contracts identical across API, web, and mobile.
- NestJS modular monolith gives clear domain boundaries, built in guards, and first class Socket.IO gateways in one deployable container.
- Neon branching, Cloudflare R2 zero egress, and MapLibre keep portfolio running costs near zero while remaining production grade.
- Matches every core constraint in `AGENTS.md`, `SYSTEM_DESIGN.md`, and `README.md`.

**Cons**:
- pnpm workspaces with Expo Metro require `node-linker=hoisted` and careful single version React/React Native alignment.
- Self hosted auth in NestJS requires disciplined implementation and testing (refresh rotation, revocation, socket auth).
- OSM based Cairo geocoding (Nominatim/Photon) has weaker house number coverage than Google Maps and may require swapping the adapter later.

### Option 2: BaaS First Stack (Supabase Postgres + Supabase Auth + Supabase Realtime + Supabase Storage + Expo + Next.js)

Replace the custom NestJS backend with Supabase managed Postgres, Auth, Realtime (Postgres Changes), and Storage, using Next.js for the dispatcher web app and Expo for the driver app, putting domain rules in Postgres RLS policies and Edge Functions.

**Pros**:
- Fastest Day 1 setup for auth, storage, and basic realtime without managing a Node container or Redis.
- Row level security enforces tenant isolation directly at the database layer.

**Cons**:
- Complex operational state machine transitions, idempotency key checks, optimistic concurrency, and custom Socket.IO room authorization become awkward to express and unit test across Edge Functions and SQL triggers.
- Ties auth, realtime, and storage tightly to one vendor, conflicting with the goal of demonstrating server authoritative NestJS architecture and provider adapters (basis: `SYSTEM_DESIGN.md`, `README.md`).
- Next.js SSR adds unnecessary complexity for a purely login walled internal operations dashboard.

### Option 3: Single Expo Universal App (Expo Router for Mobile + Web) + Fastify API + Self Hosted Docker Postgres

Use Expo Router web export to serve both dispatcher web and driver mobile from one UI codebase, pair it with a lightweight Fastify API, and run Postgres locally in Docker (and on a single VPS with Docker Compose in production).

**Pros**:
- One UI codebase to maintain instead of separate React + Vite and React Native apps.
- Fastify has lower runtime overhead than NestJS; a single VPS is predictable and cheap.

**Cons**:
- Dense desktop dispatcher workflows (multi column dispatch board, live map with overlays, filter tables, RTL desktop layouts) fight Expo web abstractions and third party map libraries.
- Fastify leaves module structure, dependency injection, WebSocket rooms, and guard conventions for you to design from scratch.
- Self managing Postgres backups, TLS, and upgrades on a raw VPS adds ops work that steals time from product engineering.

## Rationale

Option 1 directly satisfies the forces in Context. DispatchX is a workflow and reliability product, not a static CRUD app: server authoritative state transitions, idempotent offline command reconciliation, and tenant scoped WebSocket rooms are its centerpiece (basis: `AGENTS.md`, `API_REALTIME.md`). A NestJS modular monolith gives structured domain boundaries and native Socket.IO support in one deployable container, avoiding both the distributed overhead of microservices (basis: monolith first practice) and the vendor coupling of a BaaS first stack (Option 2).

Splitting the UI into React + Vite for the desktop dispatcher dashboard and Expo Development Build for the Android driver app keeps each surface native to its job without paying Next.js SSR overhead for an internal tool, while still sharing React, Redux Toolkit, RTK Query, `i18next`, and `packages/` (state machine and zod schemas) across both. Neon PostgreSQL gives ACID transactions and isolated test branches without self hosting Postgres on a VPS (Option 3). Deferring Redis/BullMQ, maps, R2, and Sentry until their respective slices arrive keeps Slice 1 thin and fast (basis: Tracer Bullet approach in `docs/scope/scope.md`, defer infrastructure until needed).

## Phase 0 assumption challenges

Per `START_HERE_PROMPT.md` item 3, the following assumptions were challenged before committing to the stack:

1. **Expo background location & OS restrictions**: Expo Go cannot run background location. Even with an Expo Development Build (`expo-location` + `expo-task-manager`), Android 14+ requires `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, and `POST_NOTIFICATIONS` (Android 13+), plus a visible foreground service notification. OEM battery killers (Samsung, Xiaomi, etc.), Doze mode, and force close still terminate tracking. JS restarts fresh after process death, so all state must live in `expo-sqlite`. Google Play requires Foreground Service and Background Location declarations with video justification. **Resolution**: Stage location as simulated GPS first (Slice 7), real foreground GPS (Slice 10), then Android background tracking proven on a physical phone with a written limits report (Slice 12).
2. **Map SDKs & routing cost**: Public `tile.openstreetmap.org` tiles and public `router.project-osrm.org` or Nominatim servers forbid production or heavy use. Mapbox and Google restrict caching and storing geocoding or route results. **Resolution**: Use MapLibre (open source renderer) with a commercial or free tier tile vendor, OpenRouteService for routes/ETA, and Nominatim/Photon for geocoding, all behind adapters. Validate real Cairo addresses before Slice 7 and swap adapters if coverage is too patchy.
3. **Realtime transport**: Plain `ws` forces rebuilding rooms, heartbeats, and reconnect; serverless API hosting breaks persistent sockets. **Resolution**: Socket.IO via NestJS gateway on a container host, authenticated on handshake and authorized on room join, with REST remaining the authoritative source of truth and full snapshot resync on reconnect.
4. **Offline state**: Telemetry (GPS samples) and critical delivery commands have opposite durability needs. **Resolution**: Keep `expo-sqlite` outbox strictly for critical commands with client generated `command_id` UUIDs and server idempotency; coalesce or drop stale GPS samples so they never block delivery commands.

## Landscape scan notes (2026-12-19)

A quick Stage (c) landscape check was run before the stack walk. Search returned summary results without primary page fetches, so exact version numbers and policy texts should be confirmed on official docs when each slice is built:
- **Expo**: SDK 54/55 era with New Architecture default; `expo-sqlite` is first party; Expo SDK 52+ auto configures Metro for monorepos via `expo/metro-config`, with `node-linker=hoisted` as the common pnpm fallback.
- **NestJS & ORM**: NestJS v11 runs on Node 22 LTS (Express 5 default; Node 20 reached end of life in April 2026); Prisma v6 remains strongest for migrations and typed CRUD, while raw SQL covers locking and geospatial queries (using separate Neon `DATABASE_URL` pooled and `DIRECT_URL` direct strings). Verify `nestjs-zod` and `@nestjs/swagger` compatibility with Express 5 during scaffold.
- **Maps & routing**: MapLibre (`@maplibre/maplibre-react-native` + `maplibre-gl`) avoids vendor lock in; OpenRouteService offers free API keys and self hosting; Cairo OSM address coverage varies on informal streets and needs a real address spike.

## References

**Project sources** (verifiable, in this repo):
- `AGENTS.md`: engineering rules, TypeScript strictness, Redux Toolkit + RTK Query, provider adapters, server authority, location and offline rules
- `START_HERE_PROMPT.md`: Phase 0 deliverables and assumption challenges
- `README.md`, `ROADMAP.md`, `PROGRESS.md`: suggested stack, six week roadmap, open Phase 0 decisions
- `docs/product/PRD.md`: personas, MVP scope, delivery lifecycle states
- `docs/architecture/SYSTEM_DESIGN.md`, `DATA_MODEL.md`, `API_REALTIME.md`, `LOCATION_ROUTING.md`, `OFFLINE_BACKGROUND.md`, `SECURITY_PRIVACY.md`
- `docs/scope/scope.md`: Tracer Bullet build approach, Beta default workflow with GA security/offline/location slices, product decisions

**Practices & standards**:
- Monolith first (modular monolith before microservices for small teams)
- ORM for CRUD, raw SQL for complex locking and geospatial queries
- Provider adapter pattern (ports and adapters) for maps, routing, geocoding, storage, push, and location
- Durable transactional outbox + idempotency keys for offline command sync
- Container hosting for stateful WebSocket workloads (vs stateless serverless functions)
- Defer infrastructure (Redis/BullMQ) until the slice that needs it

**Links** (web verified only):
- none verified (the Stage (c) search returned summary redirects rather than primary pages, so no unverified URLs are listed; confirm current versions and policies directly at `docs.expo.dev`, `nestjs.com`, `prisma.io`, `maplibre.org`, `openrouteservice.org`, `docs.sentry.io`, and Google Play Console Help when building each slice)
