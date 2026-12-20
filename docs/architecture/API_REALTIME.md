# API and Realtime Contracts

## REST endpoints (proposed)
### Deliveries
- `POST /v1/deliveries`
- `GET /v1/deliveries`
- `GET /v1/deliveries/:deliveryId`
- `POST /v1/deliveries/:deliveryId/assign`
- `POST /v1/deliveries/:deliveryId/commands`
- `GET /v1/deliveries/:deliveryId/events`

### Driver
- `GET /v1/me/assignments`
- `POST /v1/location/batch`
- `POST /v1/deliveries/:deliveryId/proof`

### Operations
- `GET /v1/operations/summary`
- `GET /v1/operations/drivers`

## Command contract
Every state-changing command should include:
- command_id (client-generated UUID)
- expected_version or expected current state where useful
- command_type
- payload
- client timestamp for diagnostic context only

Server validates authorization, current state, transition rules, and idempotency. Server timestamp is authoritative.

## WebSocket events
Example event envelope:
```json
{
  "eventId": "uuid",
  "organizationId": "uuid",
  "type": "delivery.status_changed",
  "aggregateId": "delivery-id",
  "sequence": 12,
  "occurredAt": "UTC timestamp",
  "payload": {}
}
```

Possible event types:
- delivery.created
- delivery.assigned
- delivery.status_changed
- delivery.exception_reported
- driver.location_updated
- proof.uploaded

## Socket rules
- Authenticate connection.
- Authorize room subscription server-side.
- Do not trust client-supplied organization or driver identifiers.
- Scope events to the smallest useful audience.
- Include sequence/event IDs and deduplicate on clients.
- On reconnect, client fetches authoritative snapshots and resumes event stream from a cursor if supported.
- REST remains the source of truth.

## Location ingestion
Batch location samples where appropriate. Validate coordinate bounds, accuracy, timestamp age, driver identity, assignment context, and rate limits. Reject or mark stale/outlier samples rather than showing misleading live positions.

## Error codes
- DELIVERY_NOT_FOUND
- ASSIGNMENT_FORBIDDEN
- INVALID_STATUS_TRANSITION
- COMMAND_ALREADY_PROCESSED
- STALE_DELIVERY_VERSION
- LOCATION_PERMISSION_REQUIRED
- LOCATION_SAMPLE_STALE
- PROOF_UPLOAD_INVALID
- ORGANIZATION_ACCESS_DENIED
