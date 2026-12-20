# DispatchX Question Bank

A learning log. Each slice adds a section of questions and answers so you understand **what** was built, **why** it was built that way, **what else** was possible, and **how to prove** it works. Read it top to bottom and you can explain the whole project in an interview.

## How to add a section (for you and for the agent)

Add one section when a feature or slice closes (after `/test`, or `/document` on `· GA` features). Use this shape and keep answers short and honest:

```markdown
## <#>. <Feature name> (<date>)

**Q: What does this feature do, in one sentence?**
A: ...

**Q: Why did we build it this way?**
A: ... (link the spec or ADR)

**Q: What alternatives did we reject, and why?**
A: ...

**Q: What can go wrong, and how does the code handle it?**
A: ... (offline, duplicates, stale data, permissions, unauthorized users)

**Q: How do I prove it works?**
A: ... (test names, manual steps, device evidence)

**Q: Which files should I read first?**
A: `path/to/file.ts` because ...

**Q: What would I say about this in an interview?**
A: ...
```

Add extra questions whenever something surprised you or took a while to understand. A question you had to ask once is a question worth keeping.

---

## 0. Planning the scope (2026-12-19)

**Q: What is DispatchX, in one sentence?**
A: A tool for a small courier: dispatchers create and assign deliveries on a web dashboard, drivers carry them out on an Android app that keeps working offline, and every step is recorded and checked by the server.

**Q: Why is "the map is not the product" a rule?**
A: A map with moving pins is easy to fake and proves little. The hard, valuable part is the workflow: who may do what, in which order, what happens when the network drops or two people act at once. The map comes in Slice 7, after the workflow is solid.

**Q: What is the "Tracer Bullet" build approach, and why did we pick it?**
A: Build one thin but fully real path through every layer first (database, API, web, mobile), then thicken it slice by slice. We picked it because the biggest risk in this project is the layers not connecting (auth, tenant rules, mobile to API). Slice 1 proves the whole pipe with a single create, assign, deliver loop. Alternatives: Skateboard (thinnest usable whole), Journey (one full user path per phase), Facade (fake screens first, prototype grade only).

**Q: Why do foundations come before any slice?**
A: Everything stands on them. A wrong data model or a missing tenant check is the most expensive thing to fix later, because every feature already depends on it.

**Q: Why is the delivery state machine its own foundation, separate from the data model?**
A: It is a separate decision. The data model says what we store; the state machine says which status changes are legal and who may trigger each one. Keeping it explicit and shared lets the server reject illegal moves (like delivering a cancelled job) and lets us unit test every transition.

**Q: What does "server authoritative" mean here?**
A: The phone may ask for a change, but only the server decides if it happens. The client never sets its own role, assignment, or delivery status. This stops a modified app or a stale offline queue from corrupting real data.

**Q: What is the workflow tier, and why Beta with some features at GA?**
A: It is how much checking each feature gets after it is built. Beta means verify on the real app, then write tests. Features touching security, money like risk, or private data (auth, state machine, offline sync, proof photos, location) get GA, which adds an independent code review and documentation. We chose this because the project may become a real product.

**Q: Why simulated GPS first, then real location, then background tracking?**
A: Simulation is deterministic, so the workflow and demo can be built and tested reliably. Real foreground location adds permission handling. Background tracking is the least reliable piece (Android power saving, process death), so it comes last and must be proven on a physical phone with a written report. We never present simulated data as real.

**Q: Why photo plus recipient name for proof of delivery?**
A: It is easy to show in a demo and exercises the hard security parts: private storage, short lived signed upload links, file checks, and access rules. The model stays open for a stronger method (PIN or OTP) later.

**Q: Why English and Arabic from the first slice instead of later?**
A: Adding right to left layout to finished screens means reworking every screen. Building it into the foundation costs a little now and nothing later.

**Q: Why one repository for web, mobile, and API?**
A: The state machine, event contracts, and types are shared. One repository lets all three use the same definitions, so they cannot silently drift apart.

**Q: Why invite only sign up?**
A: A courier is a closed team. Invites keep strangers out of an organization and keep tenant isolation simple. Self serve signup is deferred until the product needs it.

**Q: What are the main risks?**
A: Android background limits and battery drain, map and routing cost, WebSocket reconnects producing duplicate events, offline commands that are no longer valid when they arrive, and location privacy. Each has its own slice with explicit "Done when" checks.

**Q: Where does the plan live, and what is the next step?**
A: In `docs/scope/scope.md`. The next step is the first unticked box: `/architect stack & architecture`.

---

## 1. Stack & architecture scaffold (2026-12-19)

**Q: What does this feature do, in one sentence?**
A: Sets up the runnable pnpm and Turborepo monorepo with a NestJS API, a React and Vite web dashboard shell, an Expo Development Build Android shell, and shared TypeScript domain and contract packages.

**Q: Why did we build it this way?**
A: See [Spec 0001](specs/0001-stack-and-architecture/index.md) and [rationale.md](specs/0001-stack-and-architecture/rationale.md). One TypeScript monorepo keeps the delivery state machine and Zod API contracts identical across API, web, and mobile. Compiling `packages/*` with `tsup` into both CommonJS and ESM lets NestJS, Vite, and Expo Metro all consume them without bundler conflicts.

**Q: What alternatives did we reject, and why?**
A: We rejected a BaaS first stack (Supabase Auth, Realtime, and Edge Functions) because server authoritative state transitions, idempotent offline commands, and custom socket authorization fit a NestJS modular monolith much better. We also rejected one universal Expo web + mobile app because a dense desktop dispatch board and map UI outgrows Expo web.

**Q: What can go wrong, and how does the code handle it?**
A: With `node-linker=hoisted` (needed for Expo Metro), React version skew between web and mobile causes hook errors; we prevent this by pinning `react`, `react-dom`, `zod`, and `typescript` in pnpm `catalog:` inside `pnpm-workspace.yaml`. Invalid API config is caught at startup by Zod (`apps/api/src/config/env.ts`), and every API error is normalized into `ApiErrorEnvelope` with an `X-Request-Id` header.

**Q: How do I prove it works?**
A: Run `pnpm build` (4/4 build targets pass), `pnpm typecheck` (7/7 workspace checks pass), start `node apps/api/dist/main.js` and request `GET http://localhost:3000/v1/health` (returns HTTP 200, `X-Request-Id`, and UTC server time), and run `npx expo config --type introspect` inside `apps/mobile`.

**Q: Which files should I read first?**
A: [pnpm-workspace.yaml](../pnpm-workspace.yaml) for the single version catalog and supply chain `allowBuilds`, [packages/contracts/src/index.ts](../packages/contracts/src/index.ts) for shared Zod schemas, [apps/api/src/main.ts](../apps/api/src/main.ts) for API boot and CORS, and [apps/mobile/metro.config.js](../apps/mobile/metro.config.js) for Expo monorepo resolution.

**Q: What would I say about this in an interview?**
A: "I structured DispatchX as a pnpm and Turborepo TypeScript monorepo with a NestJS modular monolith, Vite web dashboard, and Expo Development Build Android app. Shared packages compile to dual CJS/ESM via `tsup` so Node, Vite, and Metro share one source of truth for domain types and Zod contracts, and I deferred Redis, maps, R2, and Sentry until their slices so the foundation stays fast and clean."

---

## 2. Coding standards & tooling (2026-12-19)

**Q: What does this feature do, in one sentence?**
A: Adds automated code quality guardrails across the whole monorepo (ESLint flat config, Prettier formatting, Husky + `lint-staged` pre commit hooks, and GitHub Actions CI) plus nested `AGENTS.md` context files per workspace.

**Q: Why did we build it this way?**
A: Enforcing strict TypeScript (no explicit `any`), consistent formatting, and automated CI checks right after scaffolding ensures every later slice follows the same rules automatically instead of fixing hundreds of lint or formatting issues weeks later.

**Q: What alternatives did we reject, and why?**
A: We rejected skipping hooks and relying only on manual discipline (too easy for `any` or broken imports to slip into commits). We also kept ESLint + Prettier rather than switching to Biome because NestJS decorators, React Native, and TypeScript ESLint rules are the most battle tested combination for this stack.

**Q: What can go wrong, and how does the code handle it?**
A: ESLint formatting rules can fight Prettier; `eslint-config-prettier` turns off conflicting ESLint style rules so Prettier is the single formatter. Running lint on the whole monorepo on every commit would be slow; `lint-staged` restricts the pre commit hook to only staged `.ts`, `.tsx`, and `.json` files, while GitHub Actions CI runs the full check (`build`, `typecheck`, `lint`, `format:check`, `test`) on every push and PR.

**Q: How do I prove it works?**
A: Run `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm typecheck`, and `pnpm test` from the repository root; all pass with exit code 0. Staging a `.ts` file with `: any` and committing triggers Husky + `lint-staged` and blocks the commit.

**Q: Which files should I read first?**
A: [eslint.config.mjs](../eslint.config.mjs) for the monorepo lint rules, [.github/workflows/ci.yml](../.github/workflows/ci.yml) for the CI pipeline, and [.husky/pre-commit](../.husky/pre-commit) + root [package.json](../package.json) for the `lint-staged` hook.

**Q: What would I say about this in an interview?**
A: "Right after scaffolding the monorepo, I wired a single ESLint flat config banning explicit `any`, Prettier for formatting, Husky with `lint-staged` so bad commits fail fast locally, and a GitHub Actions workflow that runs Prisma generation, Turborepo builds, strict typecheck, lint, format checks, and Vitest plus Jest integration tests on every PR."

---

## 4. Delivery state machine (2026-12-20)

**Q: What does this feature do, in one sentence?**
A: Enforces every legal delivery status transition, actor role, driver ownership check, structured reason code, and proof of delivery guard in one pure TypeScript module (`@dispatchx/domain`) paired with shared Zod validation schemas (`@dispatchx/contracts`).

**Q: Why did we build it this way?**
A: See [Spec 0003](specs/0003-delivery-state-machine/index.md) and [rationale.md](specs/0003-delivery-state-machine/rationale.md). Keeping the state machine pure and zero dependency in `@dispatchx/domain` lets the NestJS API, Vite web dashboard, and Expo mobile app run the exact same rules with zero drift and tiny bundles. Using 11 explicit named actions (`assign`, `reassign`, `unassign`, `accept`, `start_route`, `arrive`, `deliver`, `fail`, `report_exception`, `requeue`, `cancel`) maps 1 to 1 to `DeliveryEvent.eventType` (`delivery.<action>`) and distinguishes transitions that share a target status (like `unassign` vs `requeue`).

**Q: What alternatives did we reject, and why?**
A: We rejected XState v5 because adding a statechart runtime dependency to `@dispatchx/domain` adds bundle overhead and wrapper boilerplate for a flat 9 state workflow where the real complexity is authorization, reason codes, and structured HTTP rejection categories. We also rejected an API only `fromStatus -> toStatus` adjacency map because it cannot tell `reassign` (`assigned -> assigned`) apart from a no op and forces web and mobile to duplicate button eligibility logic.

**Q: What can go wrong, and how does the code handle it?**
A: Unrelated drivers trying to probe whether another driver's delivery was cancelled or delivered are blocked because ownership (`NOT_ASSIGNED_DRIVER`) is evaluated strictly before terminal state (`TERMINAL_STATE`), while `cancel` and `fail` preserve `assignedDriverId` so an offline assigned driver still receives the clear `TERMINAL_STATE` conflict. Skipping `policy` on `deliver` cannot accidentally bypass proof of delivery because `policy.requireProof` defaults fail closed to `true` (Slice 1 opts out explicitly with `{ requireProof: false }`). Blank or wrong category reasons, `'other'` without a note, notes over 500 characters, and tampered runtime role strings are all rejected with machine readable codes and zero PII or driver IDs in `details`.

**Q: How do I prove it works?**
A: Run `pnpm --filter @dispatchx/domain test` (26 tests in `index.test.ts` and `delivery-state-machine.test.ts`), `pnpm --filter @dispatchx/contracts test` (10 tests in `index.test.ts` and `delivery-transition.test.ts`), and `pnpm build; pnpm typecheck; pnpm lint; pnpm test`. The compiled CJS (`dist/index.js`) and ESM (`dist/index.mjs`) bundles were also exercised directly in Node during `/check verify` (see [verify.md](specs/0003-delivery-state-machine/verify.md)).

**Q: Which files should I read first?**
A: [packages/domain/src/delivery-state-machine.ts](../packages/domain/src/delivery-state-machine.ts) for the 11 action rule table, precedence evaluator, and `getAllowedActions` UI helper, [packages/contracts/src/delivery-transition.ts](../packages/contracts/src/delivery-transition.ts) for the aligned Zod v3 command and enum schemas, and [packages/domain/src/delivery-state-machine.test.ts](../packages/domain/src/delivery-state-machine.test.ts) for the exhaustive transition matrix tests.

**Q: What would I say about this in an interview?**
A: "I modeled the delivery lifecycle as a pure, zero dependency TypeScript action table shared by our API, web dashboard, and mobile app, with Zod v3 schemas derived directly from the domain tuples. Every transition is evaluated in a strict precedence order (role, then driver ownership, then terminal lock, then status, then payload and fail closed proof guards) so unrelated drivers can never probe terminal deliveries, while an offline assigned driver whose job was cancelled gets a deterministic `TERMINAL_STATE` rejection code instead of retrying forever."
