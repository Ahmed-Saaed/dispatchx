# DispatchX Driver Mobile App (`apps/mobile`)

## Overview

Android first React Native driver app built with Expo Development Build (`expo-dev-client`), Expo Router, Redux Toolkit, and RTK Query. Designed for field execution with local SQLite offline persistence and staged location tracking.

## Key files

| File | Owns |
|---|---|
| `app.json` | Expo app config (`com.dispatchx.driver`, `expo-router` root `./src/app`, New Architecture) |
| `metro.config.js` | Monorepo aware Metro config using `expo/metro-config` |
| `src/app/_layout.tsx` | Root Expo Router `<Stack>` wrapped in Redux `<Provider>` |
| `src/app/index.tsx` | Driver home shell |
| `src/core/store.ts` | Redux Toolkit store configuration |
| `src/core/api/dispatchxApi.ts` | RTK Query API slice targeting `EXPO_PUBLIC_API_BASE_URL` |

## Commands

```bash
pnpm --filter @dispatchx/mobile dev
pnpm --filter @dispatchx/mobile android
pnpm --filter @dispatchx/mobile typecheck
```

## Conventions

- Follow feature oriented layout (`src/app/`, `src/core/`, `src/features/`, `src/shared/`).
- Never use Expo Go for background location or SQLite validation; always use an Expo Development Build.
- Keep `react` pinned to the root pnpm `catalog:` version.
- Inherit root `AGENTS.md` rules (strict TypeScript, no `any`, why comments, permission and offline states).

## Gotchas

- On Windows with a physical Android device over USB, run `adb reverse tcp:3000 tcp:3000` so `http://localhost:3000/v1` reaches the local NestJS API.
- Do not add manual `watchFolders` or `extraNodeModules` to `metro.config.js`; `expo/metro-config` handles pnpm hoisted monorepos automatically.

## Agent skills

- [expo-dev-client](../../.agents/skills/expo-dev-client/): `expo/skills`, Expo Development Build and native workflow conventions
- [build-modern-redux-apps-modern-redux](../../.agents/skills/build-modern-redux-apps-modern-redux/): `reduxjs/redux-toolkit`, modern Redux Toolkit and RTK Query patterns
- [sentry-sdk-setup](../../.agents/skills/sentry-sdk-setup/): `getsentry/sentry-for-ai`, Sentry setup for React Native (when Feature 8 lands)

MCP servers: Expo (connected)

## Related specs

- [0001 Stack and Architecture](../../docs/specs/0001-stack-and-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
