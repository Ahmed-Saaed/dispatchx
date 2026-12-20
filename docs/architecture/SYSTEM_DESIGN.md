# System Design

## 1. High-level topology
```text
Dispatcher Surface             Driver React Native App
  ├── Dispatch board             ├── Assignment inbox
  ├── Delivery management        ├── Delivery workflow
  ├── Live map                   ├── Location capture
  └── Operations metrics         ├── Proof of delivery
          |                      └── SQLite durable outbox
          +-----------+------------------+
                      | HTTPS REST
                      | WebSocket
                      v
                NestJS API
                  ├── Identity / Organizations / RBAC
                  ├── Delivery Management / State Machine
                  ├── Assignment Service
                  ├── Location Ingestion
                  ├── Realtime Gateway
                  ├── Proof-of-Delivery Service
                  ├── Notifications
                  └── Analytics
                      |
            PostgreSQL + PostGIS (optional)
            Redis / Queue (where justified)
            Private Object Storage
```

## 2. Architectural style
Start with a modular monolith. Separate modules by domain boundary, not deployment unit. Use queues for work that must outlive an HTTP request or needs controlled retries.

## 3. Core modules
- Identity and organization membership
- Drivers and vehicles
- Deliveries and stops
- Assignment and dispatch rules
- Delivery state machine and audit events
- Location ingestion and freshness
- Realtime gateway
- Proof of delivery
- Notifications
- Operational analytics

## 4. Mobile architecture
```text
src/
  app/
  core/
    api/
    auth/
    config/
    database/
    location/
    realtime/
    sync/
    theme/
  features/
    assignments/
    deliveries/
    navigation/
    proof-of-delivery/
    driver-profile/
    settings/
  shared/
    components/
    hooks/
    utils/
```
Dispatcher surface can be a separate responsive web app or a role-based tablet/mobile interface. Decide based on portfolio time and intended demonstration. Do not build two full clients unnecessarily.

## 5. Realtime
WebSockets are suitable for bidirectional connection lifecycle and server-pushed operational events. REST remains the command/query interface. Socket rooms must be authorized by tenant and role. Events must be versioned and deduplicable.

## 6. Location
Separate:
- Permission and device collection
- Location filtering and sampling
- Upload/ingestion
- Storage and retention
- Map rendering
- Routing/ETA provider

Do not couple domain logic to one map SDK.

## 7. Reliability
- Delivery commands use idempotency keys.
- Server validates every state transition.
- Important events are persisted transactionally.
- Use outbox/inbox patterns for reliable event delivery where appropriate.
- Realtime is a notification channel, not the source of truth; clients can resync via REST.
- Location samples may be dropped or coalesced under defined policy; delivery state commands must not be silently dropped.
