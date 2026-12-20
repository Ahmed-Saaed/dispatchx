# 0003. Delivery State Machine (Rationale)

## Context

DispatchX manages deliveries across a web dashboard (dispatchers and read only operations managers) and an Android mobile app (drivers working in intermittent connectivity). Spec 0002 established the 9 canonical `DeliveryStatus` values (`queued`, `assigned`, `accepted`, `en_route`, `arrived`, `delivered`, `failed`, `exception`, `cancelled`), the 3 `UserRole` values, and the transactional storage primitives (`Delivery.version` optimistic locking and append only `DeliveryEvent`).

Without a single explicit state machine shared across the monorepo, three operational failure modes happen quickly:
1. **Illegal or skipped transitions**: A buggy client or replayed offline request marks a cancelled delivery as delivered, or jumps from `assigned` straight to `delivered`, corrupting operational metrics and audit timelines.
2. **Client and server drift**: Web, mobile, and API each maintain their own `if/else` status checks, causing UI buttons to disagree with server rules and producing inconsistent error messages.
3. **Ambiguous offline rejection handling**: When a driver taps `arrive` in airplane mode and the dispatcher cancels or reassigns the job before the phone reconnects, the mobile outbox (Slice 9) needs a deterministic rejection code to distinguish a permanent state conflict from a transient network error.

Because DispatchX is bilingual (English and Arabic) from day one, transition reasons and rejection errors must also use structured machine readable codes rather than English only strings.

## Options considered

### Option 1: Pure TypeScript Action Table and Guard Evaluator in `@dispatchx/domain` with Zod Schemas in `@dispatchx/contracts`

Model the 11 operational actions (`assign`, `reassign`, `unassign`, `accept`, `start_route`, `arrive`, `deliver`, `fail`, `report_exception`, `requeue`, `cancel`) as a declarative, typed transition table and pure guard function (`evaluateDeliveryTransition`) in `@dispatchx/domain` with zero runtime dependencies, paired with Zod v3 validation schemas in `@dispatchx/contracts`.

**Pros**:
- Zero runtime dependencies keeps `@dispatchx/domain` tiny and guarantees clean bundling across NestJS (CJS), Vite (ESM), and Expo Metro (Hermes).
- Explicit named actions map 1 to 1 to `DeliveryEvent.eventType`, cleanly supporting self status transitions like `reassign` (`assigned` → `assigned`) and distinct recovery paths (`requeue` vs `reassign` vs `cancel`).
- Trivial to unit test exhaustively across every `(status, action, role)` combination with plain Vitest assertions.

**Cons**:
- Does not ship built in statechart visualization or hierarchical substate machinery (must be maintained manually as the domain grows).
- Adding new actions or reason codes requires updating both the domain table and bilingual UI translation maps.

### Option 2: XState v5 Statechart inside `@dispatchx/domain`

Define the delivery lifecycle as an XState v5 machine (`createMachine`) with formal guards and actions, running `getNextSnapshot` in API, web, and mobile.

**Pros**:
- Formal statechart semantics with visual inspector tooling and built in support for nested or parallel states if the lifecycle grows much more complex.
- Well known ecosystem pattern for complex stateful workflows.

**Cons**:
- Adds a runtime dependency to `@dispatchx/domain` (breaking the zero dependency domain package convention) and increases bundle size and cognitive overhead for a flat 9 state operational lifecycle.
- Extracting structured, localized rejection codes and HTTP categories (`authorization` vs `conflict` vs `validation`) from XState's boolean guard failures requires extra wrapper boilerplate anyway.

### Option 3: Target Status Transition Map (`fromStatus` → `toStatus`) in `apps/api` Only

Store a simple adjacency map of allowed `fromStatus` → `toStatus` pairs inside the NestJS delivery service, letting clients pass a target status string directly.

**Pros**:
- Fastest initial code to write with minimal types.
- Keeps all transition logic inside one app (`apps/api`).

**Cons**:
- Cannot cleanly distinguish actions that share the same status pair (such as `reassign` from `assigned` → `assigned` vs a no op, or `unassign` vs `requeue` both targeting `queued`).
- Forces web and mobile to duplicate status checks for UI action buttons, inviting drift between surfaces.

## Rationale

Option 1 fits the exact forces of DispatchX. The delivery lifecycle is a flat, deterministic 9 state operational workflow where the real complexity lives in **actor authorization, assignment ownership, structured bilingual reason codes, proof policy gating, and deterministic offline rejection codes** rather than nested UI statecharts. A pure TypeScript action table in `@dispatchx/domain` delivers zero runtime dependencies, works identically in NestJS, Vite, and Expo Metro, and maps every action 1 to 1 onto `DeliveryEvent.eventType` from Spec 0002.

Named actions beat raw `fromStatus` → `toStatus` pairs (Option 3) because operational logistics relies on intent: `unassign` (pulling a driver off an active job) and `requeue` (putting a failed or exception job back into the dispatch queue) both land in `queued`, while `reassign` from `assigned` stays in `assigned` with a new driver. Modeling them as explicit actions keeps audit logs and Slice 14 operations metrics unambiguous.

Two deliberate guard choices protect future slices without complicating today's build:
- **Fail closed proof policy (`policy.requireProof`)**: Defaulting `requireProof` to `true` protects Slice 3+ from accidentally skipping proof if a caller omits `policy`, while Slice 1 passes `{ requireProof: false }` explicitly so the walking skeleton ships without a breaking signature change later.
- **Deterministic rejection precedence (`role` → `ownership` → `terminal` → `status` → `guards`)**: Checking `NOT_ASSIGNED_DRIVER` before `TERMINAL_STATE` prevents any unrelated driver from probing whether another driver's delivery reached `delivered` or `cancelled`. Because `cancel` and `fail` preserve `assignedDriverId`, the assigned driver whose offline command arrives after a dispatcher cancellation still passes ownership and receives the clear `TERMINAL_STATE` rejection.
