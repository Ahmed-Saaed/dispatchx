# DispatchX Web Dashboard (`apps/web`)

## Overview

Responsive React and Vite single page app for dispatchers and operations managers. Uses Redux Toolkit for client state and RTK Query importing request and response types directly from `@dispatchx/contracts`.

## Key files

| File | Owns |
|---|---|
| `src/main.tsx` | Mounts React root inside Redux `<Provider>` |
| `src/App.tsx` | Top level dashboard shell |
| `src/core/store.ts` | Redux Toolkit store configuration |
| `src/core/api/dispatchxApi.ts` | RTK Query API slice targeting `VITE_API_BASE_URL` |
| `vite.config.ts` | Vite dev server (port 5173) and production bundler |

## Commands

```bash
pnpm --filter @dispatchx/web dev
pnpm --filter @dispatchx/web build
pnpm --filter @dispatchx/web typecheck
```

## Conventions

- Keep `react` and `react-dom` pinned to the root pnpm `catalog:` version so the hoisted monorepo stays aligned with Expo.
- Keep styling minimal until Feature 6 (Design system & UI foundation) defines the design tokens and component library.
- Inherit root `AGENTS.md` rules (strict TypeScript, no `any`, why comments, accessibility states).

## Gotchas

- Never use `import.meta.env` without `src/vite-env.d.ts` (`/// <reference types="vite/client" />`).

## Agent skills

- [build-modern-redux-apps-modern-redux](../../.agents/skills/build-modern-redux-apps-modern-redux/): `reduxjs/redux-toolkit`, modern Redux Toolkit and RTK Query patterns
- [playwright-cli](../../.agents/skills/playwright-cli/): `microsoft/playwright-cli`, Playwright web E2E testing
- [sentry-sdk-setup](../../.agents/skills/sentry-sdk-setup/): `getsentry/sentry-for-ai`, Sentry setup for React web (when Feature 8 lands)

## Related specs

- [0001 Stack and Architecture](../../docs/specs/0001-stack-and-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
