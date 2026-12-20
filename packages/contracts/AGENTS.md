# Shared Contracts Package (`packages/contracts`)

## Overview

Shared Zod v3 schemas and TypeScript types for REST API requests, responses, error envelopes, command envelopes, and Socket.IO event envelopes. Consumed by NestJS (`nestjs-zod`) and RTK Query on web and mobile.

## Key files

| File | Owns |
|---|---|
| `src/index.ts` | `ApiErrorEnvelopeSchema`, `HealthResponseSchema`, and public re exports |
| `src/command-envelope.ts` | `CommandEnvelopeSchema` (`commandId`, `expectedVersion`, `clientOccurredAtUtc`) |
| `src/delivery-transition.ts` | Shared Zod v3 delivery status, action, reason, rejection, and `DeliveryTransitionCommandSchema` schemas |

## Commands

```bash
pnpm --filter @dispatchx/contracts build
pnpm --filter @dispatchx/contracts typecheck
pnpm --filter @dispatchx/contracts test
```

## Conventions

- Pin `zod` to the root pnpm `catalog:` version (v3) so `nestjs-zod` and all clients share one Zod instance.
- Compile dual CJS (`dist/index.js`) and ESM (`dist/index.mjs`) with `tsup`.
- Store and validate all operational timestamps as UTC ISO strings.

## Related specs

- [0001 Stack and Architecture](../../docs/specs/0001-stack-and-architecture/index.md)
- [0003 Delivery State Machine](../../docs/specs/0003-delivery-state-machine/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
