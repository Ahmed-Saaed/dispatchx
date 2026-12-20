# DispatchX — Seeded Demo Scenario

All names, phone numbers, addresses, and routes in this file are fictional demo data. Use a map area/provider with suitable coverage and avoid real customer personal data.

## Fictional operation
**Company:** Northstar Courier Demo  
**Demo area:** A compact, clearly defined urban area selected during Phase 0. Use safe, fictional recipient details.

## Roles
- **Mariam — Dispatcher:** creates and assigns deliveries.
- **Omar — Driver A:** receives and executes assigned stops.
- **Nour — Operations Manager:** views summary metrics.

## Seed deliveries
| ID | Recipient label | Priority | Window | Initial status |
|---|---|---|---|---|
| DX-1001 | Recipient A | High | 10:00–12:00 | Queued |
| DX-1002 | Recipient B | Normal | 11:00–14:00 | Queued |
| DX-1003 | Recipient C | Normal | 12:00–15:00 | Assigned to Driver B |
| DX-1004 | Recipient D | Urgent | 10:30–11:30 | Exception |

Use generated addresses in the selected demo area; don't copy real private addresses.

## Main narrative
1. Mariam opens the dispatch board and sees queued deliveries and one exception.
2. She assigns DX-1001 to Omar.
3. Omar sees the assignment in the driver app.
4. Omar starts the delivery, advances to arrived, and completes proof of delivery.
5. The dispatcher sees the event and status update.
6. The simulated GPS track moves along a pre-recorded route; UI labels it “Simulation”.
7. Omar loses connectivity and records a permitted update. It appears as pending sync.
8. Connectivity returns; the client submits the durable outbox command. Server accepts or rejects based on current state and the UI reflects the result.
9. Nour opens operations metrics and sees the delivery counted once, not duplicated.

## Required demo data
- Two drivers with different assignment loads
- At least four deliveries in varied states
- One exception reason (recipient unavailable or address issue)
- One route polyline or provider route
- One deterministic simulated location track
- One proof-of-delivery asset generated for the demo, not a real customer's photo

## What the demo must prove
- Assignment is server-authorized.
- Driver sees only assigned jobs.
- State transitions are validated.
- Location freshness is visible.
- Realtime events are authorized and deduplicated.
- Offline command is persisted before sync.
- Duplicate retry does not create duplicate completion/metrics.
- Proof of delivery is associated with the correct delivery and access policy.

## Fallback
If live location or network behavior is unstable, use a pre-recorded screen capture of the verified flow. Clearly label any simulated or recorded elements.
