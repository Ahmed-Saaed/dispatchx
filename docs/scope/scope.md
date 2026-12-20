# Scope: DispatchX

DispatchX helps a small local courier create and assign deliveries, follow drivers in the field, handle exceptions, and verify proof of delivery. Dispatchers and managers use a web dashboard; drivers use an Android first mobile app that keeps working when the network drops.

**Build approach:** Tracer Bullet (prove one real thread through database, API, web and mobile first, then thicken one segment at a time).
**Workflow:** Beta (after `/develop`: `/check verify`, then `/test`). Features that touch auth, tenant isolation, the state machine, offline sync, proof media, or location privacy are tagged `· GA` and also get a fresh model `/check review` and `/document`.

**Product decisions so far** (from the planning round, 2026-12-19):
- Two surfaces: a responsive web dashboard (dispatcher, manager) and a mobile app (driver). One repository for both apps, the API, and shared contracts.
- Android first; iOS is validated later (see Deferred).
- Vertical: local courier in one compact Cairo area (Northstar Courier demo story).
- Purpose: portfolio now, kept ready to become a real product (so no shortcuts on tenant isolation or security).
- English and Arabic with right to left layout from the first slice.
- Users join by invite only; a seeded demo organization exists for the demo.
- Proof of delivery: photo plus recipient name. Keep the proof model open for a stronger method later (PIN or OTP).
- Location staged: simulated GPS first (always labeled), then real foreground location, then background tracking proven on a physical Android phone with a written limits report.
- Cross cutting from day one: error monitoring and structured logs, accessibility, location consent and privacy page, push notifications (as its own slice).
- Learning aids: every slice adds a section to `docs/QUESTION_BANK.md`, and code carries "why" comments (see `AGENTS.md`).

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | in-progress |
| 2 | Coding standards & tooling | Foundation | in-progress |
| 3 | Data model | Foundation | done |
| 4 | Delivery state machine | Foundation | done |
| 5 | Auth, organizations & roles | Foundation | planned |
| 6 | Design system & UI foundation | Foundation | planned |
| 7 | Bilingual foundation (English, Arabic, RTL) | Foundation | planned |
| 8 | Observability baseline | Foundation | planned |
| 9 | Core dispatch loop | Slice 1 | planned |
| 10 | Full driver lifecycle & audit timeline | Slice 2 | planned |
| 11 | Proof of delivery | Slice 3 | planned |
| 12 | Dispatch board: reassign, cancel, exceptions | Slice 4 | planned |
| 13 | Invite team members | Slice 5 | planned |
| 14 | Realtime dispatcher updates | Slice 6 | planned |
| 15 | Live map with simulated driver location | Slice 7 | planned |
| 16 | Route line & ETA | Slice 8 | planned |
| 17 | Offline outbox for driver actions | Slice 9 | planned |
| 18 | Real foreground location | Slice 10 | planned |
| 19 | Location consent, privacy & retention | Slice 11 | planned |
| 20 | Background tracking on Android | Slice 12 | planned |
| 21 | Push notifications | Slice 13 | planned |
| 22 | Operations metrics dashboard | Slice 14 | planned |
| 23 | Demo release & case study | Slice 15 | planned |

## Foundations

### 1. Stack & architecture · in-progress
Pick the tools for the web dashboard, driver app, API, database, realtime, storage and map adapters, then scaffold a runnable monorepo. Also covers the Phase 0 checks the kickoff asks for (Expo background limits, map SDK cost, realtime transport).
**Done when:** the stack and its alternatives are recorded in a spec with ADRs, and web, mobile and API each boot locally from one repository.
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
- [x] Smoke check it runs: `/test`
Spec [0001](../specs/0001-stack-and-architecture/index.md) · code in `./`

### 2. Coding standards & tooling · in-progress
Capture conventions (strict TypeScript, feature folders, why comments) and install lint, format, pre commit hooks and CI from the real scaffold.
**Done when:** root `AGENTS.md` reflects the real stack, and lint, typecheck and CI run clean on an empty change.
- [x] Capture conventions + tooling choices: `/audit`
- [x] Install the tooling: `/develop tooling`
- [x] Check it runs clean: `/test`
code in `./`

### 3. Data model · done · GA
Organizations, memberships, drivers, vehicles, deliveries, stops, delivery events, locations, proofs and the event outbox, all scoped by organization.
**Done when:** every table is organization scoped, idempotency keys and version columns exist where commands need them, and later slices fit without a breaking migration.
- [x] Design it (spec): `/architect data model`
- [x] Build it: `/develop data model`
  - [x] Shared domain enums and 14 table Prisma schema with composite tenant keys (AC-1, AC-2, AC-3, AC-4, AC-7, AC-8)
  - [x] Baseline Neon migration with PostgreSQL CHECK constraints and drift check (AC-1, AC-3, AC-4, AC-5, AC-6, AC-8)
  - [x] Tenant scoped Prisma wrapper, versioned updates, idempotent command, and location helpers (AC-2, AC-4, AC-5, AC-6, AC-9)
  - [x] Idempotent Northstar Courier seed and PostgreSQL integration test suite (AC-1 to AC-9)
- [x] Verify it: `/check verify data model`
- [x] Test it: `/test data model`
- [x] Review it (fresh model): `/check review data model`
- [x] Document it: `/document data model`
Spec [0002](../specs/0002-data-model/index.md) · code in `apps/api/prisma/`, `apps/api/src/prisma/`, `packages/domain/src/index.ts`

### 4. Delivery state machine · done · GA
The legal transitions between queued, assigned, accepted, en route, arrived, delivered, failed, exception and cancelled, who may trigger each, and the recovery paths. Shared by API, web and mobile.
**Done when:** every allowed and forbidden transition is listed with its actor, and unit tests prove illegal moves (like delivering a cancelled job) are rejected.
- [x] Design it (spec): `/architect delivery state machine`
- [x] Build it: `/develop delivery state machine`
  - [x] Domain actions, reason codes, transition evaluator, and UI action helper in `packages/domain` (AC-1 to AC-6)
  - [x] Shared Zod v3 delivery transition and enum schemas in `packages/contracts` (AC-7)
  - [x] Exhaustive Vitest matrix suites across `packages/domain` and `packages/contracts` (AC-8)
- [x] Verify it: `/check verify delivery state machine`
- [x] Test it: `/test delivery state machine`
- [x] Review it (fresh model): `/check review delivery state machine`
- [x] Document it: `/document delivery state machine`
Spec [0003](../specs/0003-delivery-state-machine/index.md) · code in `packages/domain/src/delivery-state-machine.ts`, `packages/contracts/src/delivery-transition.ts`

### 5. Auth, organizations & roles · needs a decision · GA
Sign in for dispatcher, driver and manager, with role and tenant checks enforced on the server for every request and socket.
**Done when:** each role signs in on its surface, a user from another organization gets denied, and authorization tests pass.
- [ ] Design it (spec): `/architect auth, organizations & roles`

### 6. Design system & UI foundation · needs a decision
A distinct DispatchX visual language for web and mobile (the references in `images/` point to a dark green operations look and a clear stop list flow), base components, and loading, empty, error, offline and permission denied states. Accessibility built in.
**Done when:** `design.md` covers color, type, spacing and components for both surfaces, and base components pass contrast, screen reader label and large text checks.
- [ ] Design it (spec): `/architect design system & UI foundation`

### 7. Bilingual foundation (English, Arabic, RTL) · needs a decision
Translation setup and right to left layout on web and mobile, so every later screen is born bilingual.
**Done when:** a user can switch language, layouts mirror correctly in Arabic, and dates, numbers and times format per locale while staying stored in UTC.
- [ ] Design it (spec): `/architect bilingual foundation`

### 8. Observability baseline · needs a decision
Error monitoring and structured logs on API, web and mobile, with personal data and coordinates redacted.
**Done when:** a thrown error on each surface shows up in monitoring with a request id, and logs contain no recipient details or precise location.
- [ ] Design it (spec): `/architect observability baseline`

## Slice 1: Core dispatch loop

### 9. Core dispatch loop · needs a decision · GA
The walking skeleton: the dispatcher signs in on web, creates a delivery, assigns it to a seeded driver; the driver signs in on the phone, sees only that assignment, and marks it delivered; the dispatcher sees the new status on refresh. Real auth, real database, minimal seed. No proof, map, realtime or offline yet.
**Done when:** the full loop works on a real Android device against the real API, the driver cannot see other drivers' jobs, and the event is recorded with actor and server time.
- [ ] Design it (spec): `/architect core dispatch loop`

## Slice 2: Full driver lifecycle

### 10. Full driver lifecycle & audit timeline · GA
Driver accepts, starts, arrives, delivers, or fails with a reason; every command carries an idempotency key; both surfaces show the delivery timeline.
**Done when:** each transition from the state machine works from the app, a repeated command is processed once, and the timeline shows actor, reason and server time.
- [ ] Build it: `/develop full driver lifecycle & audit timeline`

## Slice 3: Proof of delivery

### 11. Proof of delivery · needs a decision · GA
Photo plus recipient name captured on delivery, uploaded through short lived signed URLs to private storage, viewable by authorized dispatchers. Proof model stays open for a PIN or OTP method later.
**Done when:** a delivery cannot complete without valid proof, files are type and size checked, unauthorized users cannot open them, and a failed upload can retry.
- [ ] Design it (spec): `/architect proof of delivery`

## Slice 4: Dispatch board

### 12. Dispatch board: reassign, cancel, exceptions
Queue filters by status and priority, reassign and cancel with a reason, resolve exceptions, with stale edits blocked by version checks.
**Done when:** two dispatchers editing the same delivery cannot overwrite each other, and reassign, cancel and exception resolution all appear on the timeline.
- [ ] Design it (spec): `/architect dispatch board`

## Slice 5: Invites

### 13. Invite team members · needs a decision
A dispatcher or admin invites drivers and managers by email into their organization.
**Done when:** an invited person can join with the right role, expired or reused invites fail, and nobody can join another organization uninvited.
- [ ] Design it (spec): `/architect invite team members`

## Slice 6: Realtime

### 14. Realtime dispatcher updates · needs a decision · GA
Server pushed delivery events to the dashboard over authorized organization rooms, with versioned envelopes, client side dedup, and resync on reconnect. REST stays the source of truth.
**Done when:** a driver status change appears on the dashboard without refresh, a duplicate event is ignored, a reconnect resyncs correctly, and an outsider cannot join the room.
- [ ] Design it (spec): `/architect realtime dispatcher updates`

## Slice 7: Live map

### 15. Live map with simulated driver location · needs a decision
Map of stops and driver markers on the dashboard, fed by a deterministic simulated GPS track that is always labeled "Simulation". Freshness and accuracy shown; stale markers never look live. Map provider behind an adapter.
**Done when:** the simulated driver moves along the demo route, the marker shows age and accuracy, and a marker older than the stale cutoff is visibly marked stale.
- [ ] Design it (spec): `/architect live map`

## Slice 8: Route & ETA

### 16. Route line & ETA · needs a decision
Show the route to the next stop and a transparent ETA (provider estimate or a simple baseline), plus a handoff to the phone's navigation app. Not marketed as optimization.
**Done when:** the dispatcher sees a route line and ETA per active delivery, the driver can open navigation, and the ETA source is labeled.
- [ ] Design it (spec): `/architect route line & ETA`

## Slice 9: Offline

### 17. Offline outbox for driver actions · needs a decision · GA
Driver actions are saved on the device before sending, retried with backoff, and shown as pending, synced, rejected or retrying. The server can reject late commands (for example after a cancel) and the driver sees why.
**Done when:** actions taken in airplane mode survive an app restart and sync once online, duplicates are processed once, and a rejected command shows a clear recovery path.
- [ ] Design it (spec): `/architect offline outbox`

## Slice 10: Real location

### 18. Real foreground location · needs a decision · GA
Real device GPS while the app is open, with adaptive sampling, batching, and full handling of denied, restricted and revoked permission. Tracking state is always visible to the driver.
**Done when:** real samples reach the dashboard with accuracy and freshness, denied permission shows a helpful screen, and sampling stays within the agreed battery budget.
- [ ] Design it (spec): `/architect real foreground location`

## Slice 11: Privacy

### 19. Location consent, privacy & retention · needs a decision · GA
Consent screen explaining when and why tracking runs, a privacy page, tracking only during a shift or active assignment, and a retention rule that deletes old location history.
**Done when:** no location is collected outside work context, history older than the retention window is removed, and only roles with an operational need can read precise history.
- [ ] Design it (spec): `/architect location consent, privacy & retention`

## Slice 12: Background tracking

### 20. Background tracking on Android · needs a decision · GA
Location continues while the app is in the background, tested on a physical Android phone across battery saver, process death and reboot, with a written report of what works and what does not.
**Done when:** a device test report documents background, terminated and battery saver behavior with evidence, and the app never claims tracking it cannot prove.
- [ ] Design it (spec): `/architect background tracking on Android`

## Slice 13: Push notifications

### 21. Push notifications · needs a decision
Notify a driver of a new or changed assignment, with in app fallback when push is off.
**Done when:** an assigned driver gets a notification that opens the right delivery, and denied notification permission degrades gracefully.
- [ ] Design it (spec): `/architect push notifications`

## Slice 14: Operations metrics

### 22. Operations metrics dashboard · needs a decision
Manager view of deliveries by status, completion rate, on time rate, exception rate and driver workload, counted from server events.
**Done when:** the numbers match the seeded scenario, a retried command never counts twice, and the manager role is read only.
- [ ] Design it (spec): `/architect operations metrics dashboard`

## Slice 15: Demo release

### 23. Demo release & case study
Full seeded Northstar scenario, release build on Android, the 5 minute demo from `DEMO_SCRIPT.md`, a backup recording, and the architecture case study with honest limitations.
**Done when:** the demo runs end to end from a clean seed, every simulated element is labeled, and the case study lists tested behavior and known limits.
- [ ] Build it: `/develop demo release & case study`

## Deferred
Out of scope for the current build pass, kept so the plan stays honest.
- **iOS validation**: run the driver app and location flows on a real iPhone · needs a decision
- **Stronger proof method**: PIN or OTP shared with the recipient · needs a decision · GA
- **Self serve signup & billing**: for turning the portfolio into a real product · needs a decision · GA
- **Product analytics**: usage events beyond operational metrics · needs a decision
- **Stop sequencing / route optimization**: only with a tested algorithm · needs a decision
- **Out of MVP per the roadmap**: multi depot, pricing, payroll, fuel, maintenance, marketplace, ML ETA, multi country

## Legend

**The decision box.** Every feature carries exactly one, the sub task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` at spec capture** | `Design it` ticked; spec linked; `Build it: /develop <feature>` + **2 to 5 milestones**; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow up enrolled |
| `in-progress` (building) | `/develop` | milestone sub boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` + milestones ticked; `Verify it` ticked |
| `done` | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Beta` → after `/test`, `GA` → after `/document`) is the suggested point to call it done |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards & tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (pre workflow) and `dropped` (de scoped, kept for history).
- **Workflow tier tag** beside a heading (e.g. `· GA`) sets that one feature's rigor above the project default; no tag inherits Beta.
- **Workflow** (header line) is the project default, what runs after `/develop`: **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`.
- **Question bank**: when a slice closes, add its section to `docs/QUESTION_BANK.md`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
