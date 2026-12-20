# Product Requirements — DispatchX

## 1. Vision
A focused operations platform that helps a small delivery team coordinate dispatch, driver execution, and delivery outcomes with reliable field visibility.

## 2. Problem
Dispatchers often coordinate work across calls, chats, spreadsheets, and disconnected tracking tools. They lack a consistent view of assignments, delivery status, exceptions, and proof of completion. Drivers need a simple workflow that remains usable under imperfect connectivity.

## 3. Personas
### Dispatcher
Needs to create and assign jobs, monitor progress, rebalance workload, and resolve exceptions.

### Driver
Needs a clear assigned-stop list, delivery instructions, status actions, navigation handoff, and proof-of-delivery capture.

### Operations manager
Needs delivery volume, completion, on-time performance, exception rates, and workload visibility.

## 4. MVP scope
- Authentication and organization membership
- Roles: dispatcher, driver, operations manager
- Delivery creation and assignment
- Explicit delivery state machine and audit timeline
- Driver assignment inbox and delivery details
- Driver status updates
- Proof of delivery (select one reliable method for MVP)
- Map with delivery stops and driver location
- Realtime operational updates
- Location freshness and accuracy indicators
- Durable offline queue for critical driver actions
- Basic operational metrics
- Demo seed data and deterministic simulated GPS mode

## 5. Out of scope
- Full fleet ERP, payroll, fuel, maintenance
- Complex multi-depot optimization
- Predictive ML ETA
- Customer-facing marketplace
- Automated pricing
- Nationwide enterprise routing
- Continuous background tracking guarantees without device validation

## 6. Core journeys
### Dispatcher
Sign in → view board → create delivery → assign driver → monitor progress → handle exception → review proof.

### Driver
Sign in → view assigned jobs → open stop → start route → arrive → complete/fail with reason → upload proof → sync pending actions.

### Manager
Sign in → view operational summary → inspect completion/on-time/exception trends.

## 7. Delivery lifecycle
Proposed states:
- queued
- assigned
- accepted
- en_route
- arrived
- delivered
- failed
- exception
- cancelled

Phase 0 must define legal transitions, permitted actors, and recovery paths. For example, only an authorized dispatcher may reassign a delivery after acceptance; a driver cannot mark a cancelled delivery delivered.

## 8. Non-functional requirements
- Server-authoritative state and authorization
- Tenant isolation
- Idempotent commands and event handling
- Location privacy and retention
- Resilient offline action queue
- Realtime updates with reconnect behavior
- Low-battery-aware location strategy
- Accessible mobile workflows
- Observable failures and operational metrics

## 9. Success measures
- Assignment-to-acceptance latency
- Delivery completion rate
- On-time completion rate
- Exception rate and resolution time
- Location freshness distribution
- Offline action sync success and conflict rate
- Duplicate command prevention
- App crash-free sessions and battery impact

Set numerical targets after baseline tests.
