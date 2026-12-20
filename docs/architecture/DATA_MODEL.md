# Data Model

Conceptual model; validate constraints and indexes during Phase 0.

## Organization
- id, name, created_at

## User
- id, email, display_name, auth_subject, created_at

## Membership
- id, organization_id, user_id, role, status
- Unique organization/user membership

## DriverProfile
- id, organization_id, user_id, vehicle_id nullable, active_status

## Vehicle
- id, organization_id, label, type, active_status

## Delivery
- id, organization_id, reference_code, recipient_label, destination_address, destination_lat, destination_lng
- priority, delivery_window_start, delivery_window_end
- status, assigned_driver_id nullable
- created_by, created_at, updated_at, version

## DeliveryStop
- id, delivery_id, sequence, address, lat, lng, instructions, status

## DeliveryEvent
- id, organization_id, delivery_id, actor_user_id, event_type, from_status, to_status
- source (dispatcher | driver | system), reason nullable, occurred_at_server, client_occurred_at nullable
- idempotency_key

## DriverLocation
- id, organization_id, driver_user_id, lat, lng, accuracy_m, heading nullable, speed nullable
- captured_at_device, received_at_server, is_simulated, source
- Apply retention policy; consider PostGIS/geospatial indexing if query patterns justify it.

## ProofOfDelivery
- id, delivery_id, uploaded_by, object_key, proof_type, recipient_label nullable, captured_at, created_at

## RealtimeEvent / Outbox
- id, organization_id, event_type, aggregate_id, payload, sequence, created_at, published_at nullable

## Constraints
- A driver may only act on an authorized active assignment.
- Status transition must be validated against current server state and actor role.
- Idempotency key unique within appropriate actor/organization scope.
- Use optimistic concurrency/version checks to prevent stale dispatcher updates.
- All queries are organization-scoped.
- Never expose precise location to roles without a legitimate operational need.
