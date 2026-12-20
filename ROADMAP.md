# DispatchX — Six-Week MVP Roadmap

A six-week target for a focused MVP. Re-estimate after Phase 0. Do not sacrifice correctness for calendar speed.

## Phase 0 — Planning
- Inspect repository and actual nine JS Mastery skills.
- Create `docs/SKILLS_MAP.md`.
- Confirm target delivery workflow, personas, screens, data model, permissions, and provider strategy.
- Produce state machine, API contracts, realtime event model, location/offline policy, test plan, and Week 1 backlog.
- Wait for approval.

## Week 1 — Foundation and access control
- Mobile and backend scaffolding, strict TypeScript, lint, CI.
- Authentication, organizations, memberships, roles.
- Design system and navigation.
- Seed data and local development environment.

**Exit:** dispatcher and driver roles can sign in; authorization tests pass.

## Week 2 — Delivery lifecycle and dispatch board
- Delivery creation and validation.
- Delivery status state machine.
- Dispatcher queue and assignment workflow.
- Driver assignment inbox.
- Audit event history.

**Exit:** dispatcher can create and assign a delivery; driver sees only authorized assignments.

## Week 3 — Driver execution and proof of delivery
- Delivery detail and stop checklist.
- En-route, arrived, delivered, failed, and exception workflows.
- Proof-of-delivery capture (choose one reliable MVP method, e.g. recipient name + photo or PIN).
- Upload and retry behavior.
- Customer/delivery timeline.

**Exit:** driver can complete or fail a delivery with a persisted, auditable result.

## Week 4 — Maps, location, and realtime
- Map view and route/stop visualization.
- Location permission and foreground tracking.
- WebSocket live updates for dispatcher.
- Location freshness/accuracy indicators.
- Background tracking prototype on physical devices; document platform limits.

**Exit:** dispatcher sees authorized driver location updates and delivery state changes in near real time.

## Week 5 — Offline, notifications, and operational metrics
- SQLite durable outbox for driver actions.
- Reconnect and conflict handling.
- Push/in-app notifications where feasible.
- Basic operational dashboard: deliveries by status, on-time rate, completion rate, driver workload.
- Location retention and access controls.

**Exit:** critical driver actions survive network interruption and sync predictably.

## Week 6 — Quality and portfolio release
- Authorization, duplicate event, reconnect, and state transition tests.
- Performance and battery checks.
- Error/empty/loading/permission states.
- Release build and seeded demo environment.
- Record product demo and write architecture case study.

**Exit:** a reproducible end-to-end demo with documented limitations and tests.

## Scope guardrails
Out of MVP: complex multi-depot optimization, dynamic pricing, payroll, fuel management, vehicle maintenance, customer marketplace, predictive ML ETAs, and multi-country operations.
