# Location, Maps, and Routing

## Principles
- Location is sensitive personal data.
- Collect only what the operational workflow needs.
- Make tracking purpose and status visible to the driver.
- Show location age and reported accuracy.
- Do not imply a marker is live if its last sample is stale.
- Keep map/routing providers behind adapters.

## Location lifecycle
1. Driver is authenticated and has an active assignment or explicitly enabled shift.
2. App checks OS permission and tracking policy.
3. Device obtains a location sample.
4. Client filters obviously invalid samples and batches within policy.
5. API authenticates driver and validates assignment/organization.
6. Server records accepted sample with server receive time.
7. Authorized dispatcher receives a realtime update.
8. Map UI displays marker, accuracy, and freshness.

## Sampling policy
Choose interval based on operational needs, movement, battery, and OS constraints. Use adaptive sampling rather than a fixed high-frequency stream. Define:
- Minimum/maximum interval
- Distance threshold
- Accuracy threshold
- Maximum batch size
- Stale sample cutoff
- Upload retry and coalescing behavior
- Battery impact measurement

Do not choose arbitrary high-frequency tracking to make the demo look impressive.

## Background behavior
Expo and native platform capabilities vary by OS version, permissions, app state, and vendor power management. Verify current documentation and physical devices. Document:
- Foreground behavior
- Background behavior
- Terminated-app limitations
- Permission downgrade/revocation
- Battery saver behavior
- Recovery after process restart

## Routing and ETA
For MVP, use provider route/ETA or a simple transparent baseline. Do not market it as route optimization unless stop sequencing is actually optimized and evaluated.

Abstract:
- Geocoding
- Route geometry
- Distance/duration estimates
- Map tiles/rendering

Review provider pricing, quotas, caching restrictions, attribution, coverage, and terms before selecting one.
