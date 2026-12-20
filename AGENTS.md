# AGENTS.md — DispatchX Engineering Rules

## Mission
Build a dependable logistics operations platform. The product must demonstrate correct operational workflows, not just a map with moving pins.

## Before coding
- Inspect repository conventions and all relevant docs.
- Inspect the actual nine JS Mastery skills available in the environment; read their real instructions. Never invent skill names.
- Create `docs/SKILLS_MAP.md` mapping verified skills to concrete tasks.
- Complete Phase 0 and get approval before feature implementation.
- Keep `PROGRESS.md` current and record significant choices as ADRs.

## Architecture
- TypeScript strict mode; avoid `any`.
- Use React Native feature-oriented architecture.
- Use Redux Toolkit for client-owned state and RTK Query for API state.
- Use a modular monolith backend initially.
- Keep map, geocoding, routing, push notification, and location providers behind adapters.
- Server is authoritative for assignments, delivery state, user roles, and operational event order.
- Enforce tenant and role access on every API and WebSocket subscription.
- Use explicit state machines for delivery lifecycle.
- Use idempotency keys for commands that may be retried.
- Store event timestamps in UTC; do not trust device clocks for authoritative ordering.

## Location and background behavior
- Request location only when required and explain the purpose.
- Handle denied, restricted, revoked, and unavailable permissions.
- Make tracking state visible to the driver.
- Handle app backgrounding, termination, process death, battery saver, low power mode, and network loss.
- Do not promise uninterrupted background tracking until verified on physical devices.
- Use adaptive sampling and avoid uploading every raw GPS sample.
- Mark location freshness and accuracy; never display stale coordinates as live.
- Define retention and access rules for location history.
- Test Android and iOS separately.

## Offline and synchronization
- Persist critical driver actions before network delivery.
- Use a durable outbox with unique command IDs and retry policy.
- Server validates each transition; client cannot force arbitrary status changes.
- Define conflict behavior for duplicate, late, and out-of-order events.
- Clearly show pending, synced, rejected, and retry states.
- Do not silently overwrite server truth with stale local state.

## Backend
- Validate every request at the boundary.
- Use database transactions for assignment and delivery state changes.
- Record actor, timestamp, source, and reason for important events.
- Enforce assignment ownership and role policy on every driver action.
- Rate-limit location ingestion and sensitive endpoints.
- Use WebSocket rooms scoped by tenant and authorized role.
- Never broadcast precise driver locations to unauthorized users.

## Learning aids (owner request)
- Write "why" comments throughout the code: explain the reason behind a decision, rule, or edge case, not just what the line does. Every module, state transition, guard, retry, and security check gets one.
- When a feature or slice closes, add its section to `docs/QUESTION_BANK.md` using the template at the top of that file.
- The feature plan lives in `docs/scope/scope.md`.

## Quality
- Unit-test state transitions and route/ETA business rules.
- Integration-test authorization, assignment, and event persistence.
- Test reconnects, duplicate commands, stale GPS, clock skew, and out-of-order events.
- E2E-test dispatcher assignment and driver proof-of-delivery.
- Validate location/background behavior on real devices.
- Include loading, empty, error, offline, and permission-denied states.

## Stack

- **Monorepo**: pnpm workspaces + Turborepo (Node 22 LTS, `node-linker=hoisted`, single React/Zod/TypeScript catalog in `pnpm-workspace.yaml`)
- **Surfaces**: NestJS v11 + Prisma v6 + Neon PostgreSQL (`apps/api`), React + Vite (`apps/web`), Expo Development Build Android first (`apps/mobile`), shared `tsup` packages (`packages/domain`, `packages/contracts`)
- **Governing spec**: [0001 Stack and Architecture](docs/specs/0001-stack-and-architecture/index.md)

## Build approach

**Tracer Bullet**: prove one real thread through database, API, web, and mobile first, then thicken one segment at a time (mirrored from `docs/scope/scope.md`).

## Commands

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm dev:api
pnpm dev:web
pnpm dev:mobile
```

## Tooling

- ESLint (flat config) + Prettier across all TypeScript workspaces
- Husky + `lint-staged` pre commit hook running lint and format on staged files
- GitHub Actions CI running `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test`

## Agent skills

- [turborepo](.agents/skills/turborepo/): `vercel/turborepo`, Turborepo task pipelines, caching, and monorepo boundaries

MCP servers: Neon (connected), Cloudflare (connected), Expo (connected)

## Context files

- [apps/api/AGENTS.md](apps/api/AGENTS.md): NestJS v11 API, Prisma v6, Neon, Zod validation, and Jest/Supertest conventions
- [apps/web/AGENTS.md](apps/web/AGENTS.md): React + Vite dispatcher dashboard, Redux Toolkit, and RTK Query conventions
- [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md): Expo Development Build Android driver app, Metro monorepo, and `adb reverse` conventions
- [packages/domain/AGENTS.md](packages/domain/AGENTS.md): Shared domain vocabulary, delivery state machine, and provider adapter interfaces
- [packages/contracts/AGENTS.md](packages/contracts/AGENTS.md): Shared Zod v3 REST and Socket.IO schemas

