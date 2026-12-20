# DispatchX API (`apps/api`)

## Overview

Modular monolith backend built with NestJS v11 (Express 5), Prisma v6 on Neon PostgreSQL, and shared Zod v3 contracts from `@dispatchx/contracts`. Serves versioned REST routes under `/v1`, OpenAPI docs at `/v1/docs`, and Socket.IO realtime rooms (added in Slice 6).

## Key files

| File | Owns |
|---|---|
| `src/main.ts` | Bootstraps NestJS, global `/v1` prefix, explicit CORS origins, Swagger at `/v1/docs` |
| `src/app.module.ts` | Root module wiring `ZodValidationPipe`, `ApiExceptionFilter`, and `RequestIdMiddleware` |
| `src/config/env.ts` | Zod validated environment variables (fails fast on bad config) |
| `src/common/request-id.middleware.ts` | Generates or forwards `X-Request-Id` on every request |
| `src/common/api-exception.filter.ts` | Normalizes all errors into `ApiErrorEnvelope` without leaking stack traces |
| `src/prisma/prisma.service.ts` | Manages PrismaClient lifecycle, tenant scoped access (`forOrganization`, `runTenantTransaction`), and Neon connectivity checks |
| `src/prisma/tenant-prisma.client.ts` | Thin typed `TenantPrismaClient` injecting `organizationId`, runtime update sanitization, and composite key lookups |
| `src/prisma/delivery-persistence.helpers.ts` | Optimistic concurrency (`applyVersionedDeliveryUpdate`), idempotent commands, skew guarded GPS snapshots, and shift status clearing |
| `src/prisma/prisma-error.util.ts` | Maps Prisma `P2002`/`P2003`/`P2025` to HTTP 409/400/404 without leaking constraint names |
| `prisma/schema.prisma` | 14 table baseline PostgreSQL schema with composite `(organizationId, id)` Restrict foreign keys |
| `prisma/seed.ts` | Idempotent Northstar Courier demo seed CLI entrypoint (`tsx prisma/seed.ts`) |

## Commands

```bash
pnpm --filter @dispatchx/api dev
pnpm --filter @dispatchx/api build
pnpm --filter @dispatchx/api typecheck
pnpm --filter @dispatchx/api test
pnpm --filter @dispatchx/api test:integration
pnpm --filter @dispatchx/api prisma:generate
pnpm --filter @dispatchx/api prisma:migrate:dev
pnpm --filter @dispatchx/api prisma:seed
```

## Conventions

- Validate every request and response boundary with `nestjs-zod` and schemas from `@dispatchx/contracts`.
- Scope every database query and mutation by `organizationId`; never bypass tenant scoping in raw SQL.
- Use `tsc -p tsconfig.build.json` for production builds (`dist/main.js`).
- Inherit root `AGENTS.md` rules (strict TypeScript, no `any`, UTC server timestamps, why comments).

## Gotchas

- Express 5 (`path-to-regexp` v8) requires named wildcards (`'{*path}'`) in middleware routes instead of `'*'`.
- Neon uses PgBouncer pooling for runtime (`DATABASE_URL`) and a direct connection for migrations (`DIRECT_URL`).

## Agent skills

- [nestjs-best-practices](../../.agents/skills/nestjs-best-practices/): `kadajett/agent-nestjs-skills`, NestJS modules, guards, DI, and security patterns
- [prisma-client-api](../../.agents/skills/prisma-client-api/): `prisma/skills`, Prisma Client queries, filters, and transactions
- [prisma-database-setup](../../.agents/skills/prisma-database-setup/): `prisma/skills`, Prisma schema and Neon PostgreSQL configuration
- [sentry-nestjs-sdk](../../.agents/skills/sentry-nestjs-sdk/): `getsentry/sentry-for-ai`, Sentry instrumentation for NestJS (when Feature 8 lands)

MCP servers: Neon (connected), Cloudflare (connected)

## Related specs

- [0001 Stack and Architecture](../../docs/specs/0001-stack-and-architecture/index.md)
- [0002 Data Model](../../docs/specs/0002-data-model/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
