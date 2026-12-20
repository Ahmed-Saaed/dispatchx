# Offline and Background Execution

## Two classes of data
### Critical commands
Examples: accept assignment, arrived, delivered, failed with reason. Persist locally before network send. These require durable IDs, retry, and server idempotency.

### Replaceable telemetry
Location samples can be coalesced or dropped according to freshness and battery policy. They must not block critical delivery commands.

## Durable outbox
Suggested local fields:
- command_id
- delivery_id
- command_type
- payload
- created_at_device
- attempt_count
- next_retry_at
- status: pending | sending | synced | rejected
- last_error_code

## Sync algorithm
1. Persist command to SQLite transactionally.
2. Attempt submission when online.
3. Server checks authorization, idempotency, and current state.
4. Mark synced on accepted response.
5. Mark rejected with actionable reason if invalid.
6. Retry transient errors with bounded exponential backoff.
7. On app restart, resume pending commands.
8. Reconcile delivery snapshot from server after reconnect.

## Conflict policy
- Server state is authoritative.
- Never silently replay an invalid transition.
- If a dispatcher cancels/reassigns while driver is offline, the queued driver command may be rejected.
- Show rejection and recovery path to the driver.
- Do not reorder dependent commands for the same delivery.
- Device timestamps are diagnostic, not authoritative ordering.

## Background tasks
- Separate location sampling from critical command sync.
- Respect OS scheduling and permission constraints.
- Test process death and device reboot where possible.
- Do not claim background tracking reliability without device evidence.
- Measure battery and data consumption.
