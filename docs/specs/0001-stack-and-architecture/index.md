# 0001. DispatchX Stack and Architecture

**Date**: 2026-12-19
**Status**: In Progress

## Summary

DispatchX will be built as a single TypeScript monorepo (one code repository holding all apps and shared code) with a React and Vite web dashboard for dispatchers and managers, an Expo Development Build Android app for drivers, and a NestJS modular monolith API backed by PostgreSQL on Neon. State management uses Redux Toolkit and RTK Query on both clients, realtime updates use Socket.IO over tenant scoped rooms, proof photos go to Cloudflare R2 through signed URLs, and maps, routing, and geocoding sit behind provider adapters using MapLibre, OpenRouteService, and Nominatim or Photon. For building, the first scaffold installs only the runnable skeleton (API, web, mobile, shared contracts, Prisma, Neon), while later slices add Redis and BullMQ, maps, R2, Sentry, and push notifications only when those slices begin.

## Decision

**Chosen option**: Option 1: TypeScript Monorepo with NestJS Modular Monolith, React + Vite Web, Expo Development Build Mobile, and Neon PostgreSQL

Build DispatchX as a pnpm and Turborepo TypeScript monorepo with a NestJS modular monolith API, a React and Vite dispatcher web app, an Expo Development Build Android driver app, and Neon PostgreSQL managed through Prisma, keeping every external provider (maps, routing, geocoding, object storage, push, location) behind an adapter interface.

**Implementation skills**: `turborepo` (`vercel/turborepo`, `.agents/skills/turborepo/`) · `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`) · `nestjs-best-practices` (`kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `prisma-client-api` (`prisma/skills`, `.agents/skills/prisma-client-api/`) · `prisma-database-setup` (`prisma/skills`, `.agents/skills/prisma-database-setup/`) · `build-modern-redux-apps-modern-redux` (`reduxjs/redux-toolkit`, `.agents/skills/build-modern-redux-apps-modern-redux/`) · `sentry-sdk-setup` (`getsentry/sentry-for-ai`, `.agents/skills/sentry-sdk-setup/`) · `sentry-nestjs-sdk` (`getsentry/sentry-for-ai`, `.agents/skills/sentry-nestjs-sdk/`) · `playwright-cli` (`microsoft/playwright-cli`, `.agents/skills/playwright-cli/`) · `neon-postgres` (installed globally)

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Monorepo & package manager | pnpm workspaces + Turborepo (`node-linker=hoisted` in `.npmrc` for Metro); `packages/*` compiled with `tsup` (dual CJS + ESM + `.d.ts`) via Turborepo `^build` | Shares the delivery state machine, zod schemas, and event types across NestJS (CJS), Vite (ESM), and Expo Metro without module resolution errors (basis: `AGENTS.md`, Expo monorepo convention). |
| Language & runtime | TypeScript (strict mode, no `any`) on Node 22 LTS (pinned via `engines` and `.nvmrc`) | Node 20 passed end of life in April 2026; strict TypeScript enforces shared domain contracts across API, web, and mobile (basis: `AGENTS.md`). |
| Architecture pattern | Modular monolith (NestJS domain modules in one deployable unit) | Small team and early stage benefit from single deployment simplicity and strict module boundaries without distributed system overhead (basis: `SYSTEM_DESIGN.md`, monolith first practice). |
| Backend API | NestJS v11 on Express 5, REST JSON under `/v1`, `nestjs-zod` + Zod v3 + `@nestjs/swagger` for validation and OpenAPI, standard error envelope (`code`, `message`, `requestId`, `details`) + `X-Request-Id` header | Maps cleanly to domain modules with built in guards and WebSocket gateways; `nestjs-zod` bridges shared Zod contracts directly into NestJS validation and Swagger without duplicating DTOs (basis: `README.md`, `SYSTEM_DESIGN.md`). |
| Primary database | PostgreSQL on Neon (managed, database branching, scale to zero), using separate `DATABASE_URL` (pooled) and `DIRECT_URL` (direct for migrations) with wakeup timeouts | Relational ACID transactions and row locking are required for assignment and delivery state changes; separate pooled and direct URLs prevent migration locks on PgBouncer (basis: `DATA_MODEL.md`, `AGENTS.md`). |
| ORM & migrations | Prisma v6 (with raw SQL only for locking or geospatial queries, wrapped so tenant scoping is never bypassed) | Provides clear schema migrations and typed queries for standard CRUD; PostGIS vs plain `lat`/`lng` floats is settled in Feature 3 (basis: `README.md`, ORM for CRUD and SQL for complexity). |
| Authentication & RBAC | Self hosted auth inside NestJS (email + password using `argon2`, short lived JWT access tokens, rotating hashed refresh tokens in DB, server side tenant and role guards) | Fits invite only onboarding and keeps role, membership, and tenant authority strictly on the server across REST and WebSockets; token storage (`expo-secure-store`, web cookie vs bearer), refresh race grace window, and socket revocation are settled in Feature 5 (basis: `SECURITY_PRIVACY.md`, `AGENTS.md`). |
| Dispatcher & manager web | React + Vite single page app (TypeScript), pinned to the exact React version required by Expo via pnpm `catalog:` / `overrides`; unstyled plain CSS in scaffold until Feature 6 | Login walled dashboard needs no SSR; pinning one React version across the hoisted workspace prevents duplicate React hook errors and broken Android builds (basis: `SYSTEM_DESIGN.md`). |
| Driver mobile runtime | Expo Development Build (current stable SDK, New Architecture), Expo Router, Android first (iOS deferred per `scope.md`); plain `StyleSheet` in scaffold until Feature 6 | Background location and native SQLite require a Development Build (Expo Go cannot run background location tasks); EAS Build produces repeatable Android APKs (basis: `LOCATION_ROUTING.md`, `README.md`). |
| Mobile local persistence | `expo-sqlite` | First party local SQLite database for assigned jobs, durable offline command outbox, and last known route snapshot that survives process death (basis: `OFFLINE_BACKGROUND.md`). |
| Client state & API cache | Redux Toolkit + RTK Query on web and mobile, importing request and response types directly from `packages/contracts` | Matches repository rules and unifies client state, API caching, and pending outbox indicators without an extra OpenAPI codegen step inside the monorepo (basis: `AGENTS.md`). |
| Realtime transport | Socket.IO via `@nestjs/platform-socket.io` (JWT handshake auth, server side tenant and role room join checks) | Built in rooms, reconnect, and Redis adapter scaling fit tenant scoped operational events while REST remains the source of truth (basis: `API_REALTIME.md`, `SYSTEM_DESIGN.md`). |
| Background jobs & cache | Redis + BullMQ (`@nestjs/bullmq`), deferred until the first slice that needs it (realtime scaling, push fan out, retries) | Avoids running unused infrastructure during Slice 1 while giving a standard retryable queue and Socket.IO adapter when realtime and push arrive (basis: `README.md`, defer infrastructure until needed). |
| Proof of delivery storage | Cloudflare R2 via S3 compatible API behind a `StorageAdapter` (short lived presigned upload and download URLs) | Private object storage with zero egress fees; keeping it behind an S3 adapter allows switching to AWS S3 or Neon Object Storage without touching domain code (basis: `SECURITY_PRIVACY.md`, `AGENTS.md`). |
| Maps | MapLibre (`@maplibre/maplibre-react-native` + `maplibre-gl`) behind a `MapAdapter` with a commercial or free tier tile vendor (never public `tile.openstreetmap.org`) | Open source renderer avoids vendor lock in and supports both mobile and web; tile vendor is swappable behind the adapter (basis: `LOCATION_ROUTING.md`, `AGENTS.md`). |
| Routing, ETA & geocoding | OpenRouteService for routes and ETA, Nominatim or Photon for geocoding, all behind `RoutingAdapter` and `GeocodingAdapter` | Free tier and self hostable for portfolio use; adapter boundary lets us swap to Mapbox or Google if Cairo address coverage proves insufficient (basis: `LOCATION_ROUTING.md`). |
| Push notifications | `expo-notifications` + Expo Push Service (FCM credentials via EAS for Android) behind a `NotificationAdapter` | Standard Expo delivery path with receipt checking for invalid tokens; degrades cleanly to in app inbox when permission is denied (basis: `ROADMAP.md`). |
| Internationalization & RTL | `i18next` + `react-i18next` on web and mobile, `expo-localization`, CSS logical properties (`dir="rtl"`) on web, `I18nManager.forceRTL` with reload on mobile | Single translation key format across surfaces; building RTL into the foundation avoids reworking every screen later (basis: `docs/scope/scope.md`). |
| Observability | Sentry (`@sentry/react-native`, `@sentry/nestjs`, `@sentry/react`) with PII and coordinate scrubbing + `pino` structured JSON logs in API | Gives crash reports, request IDs, and structured audit visibility across all three surfaces while redacting recipient personal data and exact coordinates (basis: `SECURITY_PRIVACY.md`, `README.md`). |
| Testing | Jest + React Native Testing Library (mobile), Jest + Supertest (API), Vitest (shared packages and web), Maestro (mobile E2E), Playwright (web E2E) | Covers unit tests for the state machine, integration tests for auth and transitions, and E2E tests for dispatcher assignment and driver proof of delivery (basis: `AGENTS.md`). |
| Local dev & CI | Docker Compose for local Redis (when needed), Neon branches for PostgreSQL, zod validated `.env` at startup, `adb reverse` over USB (LAN IP fallback) for Windows to Android API access with explicit dev CORS origins, GitHub Actions CI | Keeps local setup light on Windows while matching production Postgres behavior; `adb reverse` avoids local firewall headaches on physical Android devices (basis: `ROADMAP.md`). |
| Hosting (target) | Container host (Fly.io or Railway class) for API, static host (Cloudflare Pages or Vercel) for web, EAS for Android builds | NestJS with persistent Socket.IO connections needs a long running container, not serverless functions; exact host is picked at the demo release slice (basis: stateful workload practice). |

## Repository layout & scaffold boundary

```text
dispatchx/
  apps/
    api/          # NestJS modular monolith (REST /v1 + Socket.IO gateway + Prisma)
    web/          # React + Vite dispatcher and operations manager dashboard
    mobile/       # Expo Development Build driver app (Android first, Expo Router)
  packages/
    domain/       # Delivery state machine, transition rules, shared domain types
    contracts/    # Shared zod schemas for REST commands, responses, and Socket.IO envelopes
    i18n/         # Shared English and Arabic translation dictionaries and keys
    config/       # Shared TypeScript and lint presets
  docs/           # Product, architecture, scope, specs, ADRs, question bank
```

**Scaffold boundary (what `/develop` installs first):**
- Install only the runnable skeleton needed for Slice 1: pnpm + Turborepo workspace (Node 22 LTS, `node-linker=hoisted`, single React version via `catalog:`), `apps/api` (NestJS v11 + Express 5 + `nestjs-zod` + Prisma v6 + Neon `DATABASE_URL` / `DIRECT_URL` + health endpoint + standard error envelope + zod env validation), `apps/web` (React + Vite + Redux Toolkit unstyled shell), `apps/mobile` (Expo Development Build + Expo Router + Redux Toolkit unstyled shell), and `packages/config` (shared `tsconfig`), `packages/domain`, and `packages/contracts` (compiled with `tsup` dual CJS/ESM).
- Do **not** install `packages/i18n` (Feature 7), styling kits (Feature 6), Redis/BullMQ, Socket.IO Redis adapter, MapLibre, OpenRouteService client, Cloudflare R2 SDK, `expo-location`, `expo-notifications`, or Sentry during the initial scaffold; each later slice installs and wires its own dependencies when built.

**Required adapter interfaces (defined before external SDKs are wired):**
- `LocationProviderAdapter` (simulated GPS track vs real device foreground/background GPS)
- `MapProviderAdapter`, `RoutingAdapter`, `GeocodingAdapter`
- `StorageAdapter` (presigned upload/download for proof of delivery)
- `NotificationAdapter` (Expo Push vs in app fallback)

## Consequences

**Positive**:
- One TypeScript language and one monorepo let the delivery state machine and command schemas live in `packages/` as a single source of truth, preventing API, web, and mobile drift.
- Modular monolith plus Neon branching keeps Day 1 operational overhead low while preserving clean domain boundaries if a module ever needs extraction.
- Putting maps, routing, geocoding, storage, push, and location behind adapters protects the product from provider pricing changes or Cairo address coverage gaps.
- Using Expo Development Builds from the start avoids a painful late migration away from Expo Go when SQLite and background location arrive.

**Negative / tradeoffs**:
- pnpm workspaces with Expo Metro require `node-linker=hoisted` (or careful Metro config) and strict single version alignment for React and React Native; upgrading Expo SDKs needs discipline.
- Self hosted auth in NestJS means we own password hashing (`argon2`), refresh token rotation, token revocation, and lockout rules; any shortcut here is a security bug (mitigated by `· GA` review on Feature 5).
- OpenRouteService and Nominatim or Photon have weaker informal address coverage in Cairo than Google Maps; we accept this for portfolio cost and must validate real Cairo addresses before Slice 7.
- Android background location is restricted by Android 14+ foreground service declarations, OEM battery savers, and Play Console policy; uninterrupted tracking cannot be promised until proven on a physical Android phone.
- Adding web + mobile + API in one monorepo increases CI time unless Turborepo task caching and path filtering are configured cleanly.
- In memory rate limiting in NestJS only protects a single API instance; moving past one replica requires switching the rate limiter store to Redis when Redis is added.
- iOS physical device validation (noted in `AGENTS.md`) is explicitly deferred per `docs/scope/scope.md` until Android is proven.

**Neutral**:
- Web uses Vitest while mobile and API use Jest; both share the same Jest style assertion API, so cognitive overhead is small.
- Exact cloud host selection (Fly.io vs Railway, Cloudflare Pages vs Vercel) is intentionally deferred to Slice 15 so hosting setup does not block early slices.

## Follow-up

- [ ] Feature 3 (Data model) must settle PostGIS geometry vs plain `lat`/`lng` floats and enforce tenant scoping on any raw SQL queries.
- [ ] Feature 5 (Auth, organizations & roles) must settle mobile `expo-secure-store` usage, web refresh transport (`HttpOnly` cookie vs bearer), refresh token rotation grace window for concurrent REST and Socket.IO calls, and mid session Socket.IO revocation.
- [ ] Feature 7 (Bilingual foundation) must configure Android `supportsRtl` in `app.json` and a real native reload path for `I18nManager.forceRTL`.
- [ ] Project wide skills installed in `.agents/skills/` (`turborepo`, `nestjs-best-practices`, `prisma-client-api`, `prisma-database-setup`, `build-modern-redux-apps-modern-redux`, `expo-dev-client`, `playwright-cli`, `sentry-sdk-setup`, `sentry-nestjs-sdk`) are not yet referenced in root `AGENTS.md` (and `docs/SKILLS_MAP.md`). Create `docs/SKILLS_MAP.md` before feature coding and capture skill pointers during Feature 2 (`/audit`) so only relevant skills load per area (for example `apps/api/AGENTS.md` for NestJS and Prisma, `apps/mobile/AGENTS.md` for Expo, `apps/web/AGENTS.md` for Playwright).
- [ ] Optional MCP plugins selected by you (`Sentry`, `Cloudflare`, `Expo`): add them from the Marketplace cards if you want live MCP access when those slices begin (`Neon` MCP is already connected).
- [ ] Before Slice 7 (Live map) and Slice 8 (Route line & ETA), run a small spike testing 10 real Cairo addresses against Nominatim/Photon and OpenRouteService to confirm acceptable geocoding and routing quality; switch the adapter to Mapbox or Google if coverage is too weak.
- [ ] Before Slice 12 (Background tracking on Android), verify current Expo SDK version, `expo-location` foreground service config, and Android 14+ permissions (`ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`) on a physical Android device.
- [ ] Create `docs/adr/0001-stack-and-architecture.md` (or link this spec from `docs/adr/README.md`) and update `PROGRESS.md` once the scaffold boots.

## Rationale

Reasoning, full stack alternatives considered, Phase 0 assumption challenges, landscape scan notes, and references: see [rationale.md](rationale.md).
