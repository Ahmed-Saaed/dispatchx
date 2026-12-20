# DispatchX — 4–5 Minute Portfolio Demo Script

## Demo objective
Show an end-to-end operational workflow and explain the engineering behind it. Do not spend the demo clicking through generic CRUD screens.

## Setup
Use the fictional seeded operation in `DEMO_SCENARIO.md`. Prepare two sessions:
- Dispatcher session (web/tablet dashboard or dispatcher surface)
- Driver session (Android emulator or physical device)

Use a deterministic simulated GPS track for the main demo. Clearly label it as simulated. If real device GPS is used, state that separately.

## Run of show

### 0:00–0:30 — The problem
“Dispatch teams need to coordinate deliveries while conditions change in the field. A static list is not enough: the dispatcher needs current operational state, and drivers need a reliable workflow even when connectivity is poor.”

### 0:30–1:15 — Dispatcher creates and assigns
- Show the dispatch board with queued deliveries.
- Open one delivery and inspect destination, priority, delivery window, and notes.
- Assign it to Driver A.
- Explain server-side authorization and the delivery state machine.

### 1:15–2:00 — Driver executes
- Switch to Driver A.
- Show the assigned delivery and stop details.
- Start the delivery, mark arrived, and complete proof of delivery.
- Show the resulting event timeline.

### 2:00–2:45 — Live operational visibility
- Return to dispatcher.
- Show the driver's location marker and freshness/accuracy indicator.
- Advance the deterministic simulated route.
- Show the delivery status updating through realtime events.
- Explain WebSocket authorization and event deduplication.

### 2:45–3:30 — Failure and recovery
- Simulate network loss on driver device.
- Queue a permitted driver action locally.
- Restore network and show outbox synchronization.
- Explain idempotency and conflict policy.
- Do not fake a successful sync; show actual pending/synced/rejected state.

### 3:30–4:30 — Engineering depth
Show one or two:
- Delivery state machine and transition tests
- WebSocket event contract
- Location sampling/freshness policy
- Offline outbox design
- Authorization tests
- Battery/background behavior results from physical-device testing

### 4:30–5:00 — Close
“DispatchX demonstrates how I approach real-time mobile systems: explicit domain rules, reliable synchronization, privacy-aware location handling, and observable failure recovery.”

## Demo discipline
- Use seeded fictional data only.
- Keep the main path deterministic.
- Have a backup recording in case device/network behavior fails.
- Never present simulated GPS as real tracking.
- Mention known limitations honestly.
