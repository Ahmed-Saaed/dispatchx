# DispatchX — Logistics & Fleet Operations Platform

DispatchX is a portfolio-grade logistics product for coordinating deliveries, drivers, and dispatch operations. It is designed to demonstrate real-time systems, geolocation, operational state machines, and resilient mobile workflows.

## Product promise
**Know what's happening in the field. Make the next delivery decision with confidence.**

## Core users
- Dispatcher: monitors the operation, assigns deliveries, handles exceptions.
- Driver: receives assigned stops, navigates the route, updates delivery status, captures proof of delivery.
- Operations manager: monitors performance, delays, fleet utilization, and service levels.

## Suggested stack
- Mobile: React Native, Expo Development Builds, TypeScript strict, Expo Router
- State: Redux Toolkit + RTK Query
- Local persistence: SQLite for assigned jobs, queued driver actions, and last-known route snapshot
- Backend: Node.js + NestJS + TypeScript, PostgreSQL + Prisma
- Realtime: WebSockets with authenticated, authorized room subscriptions
- Maps/location: provider abstraction; choose a provider after verifying pricing, coverage, SDK compatibility, and routing terms
- Background tasks: Expo/native capabilities verified against current Android/iOS constraints
- Queue: Redis + BullMQ or equivalent for notifications and asynchronous tasks where justified
- Tests: Jest, React Native Testing Library, Supertest, Maestro
- Delivery/observability: GitHub Actions, EAS Build, Sentry, structured logs and metrics

Do not assume background location works continuously or identically across platforms. Prove it on physical devices and document limitations.

## Documents
- `AGENTS.md` — engineering rules
- `PROGRESS.md` — current status and decisions
- `ROADMAP.md` — six-week focused MVP plan
- `START_HERE_PROMPT.md` — kickoff instructions
- `DEMO_SCRIPT.md` — guided product demo
- `DEMO_SCENARIO.md` — seeded demo story and sample operational data
- `docs/product/PRD.md` — product requirements
- `docs/architecture/SYSTEM_DESIGN.md` — architecture and module boundaries
- `docs/architecture/DATA_MODEL.md` — entities and invariants
- `docs/architecture/API_REALTIME.md` — REST and WebSocket contracts
- `docs/architecture/LOCATION_ROUTING.md` — location and route design
- `docs/architecture/OFFLINE_BACKGROUND.md` — offline and background behavior
- `docs/architecture/SECURITY_PRIVACY.md` — access control and location privacy
- `docs/adr/README.md` — architecture decision records

## Recommended implementation order
1. Finish Phase 0 and approve the architecture.
2. Build dispatcher and driver critical paths using simulated location first.
3. Add real device location and background behavior after the operational state machine works.
4. Add live map/realtime updates.
5. Harden offline behavior, tests, and observability.
6. Prepare the guided demo and case study.
