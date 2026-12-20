# DispatchX — Progress Tracker

## Status
- [ ] Phase 0 — Product and architecture approval
- [ ] Week 1 — Foundation, design system, auth, roles
- [ ] Week 2 — Delivery lifecycle and dispatcher workflows
- [ ] Week 3 — Driver app and proof of delivery
- [ ] Week 4 — Maps, location, and realtime
- [ ] Week 5 — Offline reliability, notifications, analytics
- [ ] Week 6 — QA, release, demo, and case study

## Decisions required in Phase 0
- [ ] Initial delivery vertical (local courier, e-commerce last-mile, or internal fleet)
- [ ] One city/region for demo map coverage
- [ ] Driver tracking policy and consent UX
- [ ] Location sampling interval and battery budget
- [ ] Background location implementation feasibility per OS
- [ ] Map/geocoding/routing provider and cost
- [ ] ETA strategy: provider estimates vs simple baseline model
- [ ] Offline assignment and delivery update policy
- [ ] Proof-of-delivery requirements (photo, recipient name, signature, PIN)
- [ ] Role permissions and dispatcher visibility
- [ ] Android-first vs simultaneous iOS validation
- [ ] Monorepo vs separate repositories

## Assumptions
- MVP is for a small courier operation, not a nationwide enterprise fleet.
- Roles: dispatcher, driver, operations manager.
- Dispatcher web dashboard is optional; MVP may use a responsive web surface or a dedicated mobile/tablet dispatcher view. Decide in Phase 0.
- Driver app is React Native.
- Initial demo uses seeded fictional delivery data and a defined demo area.
- Simulated location is acceptable for deterministic demo/testing, but real device location must be separately implemented and validated.
- No autonomous route optimization claims without a tested algorithm/provider integration.

## Risks
- Mobile OS background execution restrictions
- Location permission denial and battery drain
- Map/routing provider cost and quotas
- WebSocket reconnect and duplicate event handling
- Offline status conflicts
- Location privacy and retention
- Scope expansion into full fleet ERP

## Session log
Record date, completed work, tests, decisions, blockers, and next actions.
