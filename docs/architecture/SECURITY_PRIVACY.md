# Security and Location Privacy

## Authorization
- Every delivery, driver, vehicle, location, proof, and metric query is organization-scoped.
- Driver can access only assigned work and permitted history.
- Dispatcher can access operational information within their organization.
- Manager access is read-oriented unless explicitly granted more.
- WebSocket subscriptions receive the same authorization scrutiny as REST endpoints.

## Location privacy
- Explain when and why tracking is active.
- Avoid collecting location outside defined work/shift context.
- Define retention duration and deletion process.
- Restrict exact location history to roles with operational need.
- Avoid exposing recipient personal information in logs or broad event payloads.
- Display simulated location clearly in demo and development modes.

## Proof of delivery
- Private object storage.
- Short-lived signed upload/download URLs.
- Validate file size/type/signature.
- Associate proof with delivery and authorized actor.
- Define who can view/download and retention policy.
- Use generated fictional demo assets.

## Operational security
- Validate all inputs.
- Rate-limit location ingestion and state-changing commands.
- Use idempotency and optimistic concurrency.
- Store secrets in managed configuration.
- Redact logs and telemetry.
- Audit assignment, cancellation, status changes, and proof access.
- Test horizontal privilege escalation and unauthorized socket subscriptions.
