# Shared Domain Package (`packages/domain`)

## Overview

Pure TypeScript domain vocabulary, delivery state machine (Feature 4), and external provider adapter interfaces (`LocationProviderAdapter`, `MapProviderAdapter`, `RoutingAdapter`, `GeocodingAdapter`, `StorageAdapter`, `NotificationAdapter`). Shared across API, web, and mobile with zero framework dependencies.

## Key files

| File | Owns |
|---|---|
| `src/index.ts` | Canonical delivery statuses, user roles, and public exports |
| `src/delivery-state-machine.ts` | Pure delivery state machine (`evaluateDeliveryTransition`, `getAllowedActions`, actions, categorized reason codes, and rejection guards) |
| `src/adapters.ts` | Provider adapter interfaces keeping external SDKs out of domain logic |

## Commands

```bash
pnpm --filter @dispatchx/domain build
pnpm --filter @dispatchx/domain typecheck
pnpm --filter @dispatchx/domain test
```

## Conventions

- Keep this package free of framework, HTTP, or database imports.
- Compile dual CJS (`dist/index.js`) and ESM (`dist/index.mjs`) with `tsup` so NestJS, Vite, and Expo Metro all resolve it.

## Related specs

- [0001 Stack and Architecture](../../docs/specs/0001-stack-and-architecture/index.md)
- [0002 Data Model](../../docs/specs/0002-data-model/index.md)
- [0003 Delivery State Machine](../../docs/specs/0003-delivery-state-machine/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
