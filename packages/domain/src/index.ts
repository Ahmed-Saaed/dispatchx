/**
 * Why: All client facing domain enums are defined once in @dispatchx/domain so the API,
 * Prisma schema, web dashboard, and mobile app can never drift on spelling or allowed values.
 * Full delivery transition rules and actor guards are implemented in Feature 4.
 */

export const DELIVERY_STATUSES = [
  'queued',
  'assigned',
  'accepted',
  'en_route',
  'arrived',
  'delivered',
  'failed',
  'exception',
  'cancelled',
] as const;

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const USER_ROLES = ['dispatcher', 'driver', 'operations_manager'] as const;

export type UserRole = (typeof USER_ROLES)[number];

/**
 * Why: DispatchX supports English and Arabic (RTL) from day one; storing the locale enum
 * in one shared module guarantees consistent user preference validation across surfaces.
 */
export const LOCALES = ['en', 'ar'] as const;

export type Locale = (typeof LOCALES)[number];

export const DELIVERY_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;

export type DeliveryPriority = (typeof DELIVERY_PRIORITIES)[number];

export const VEHICLE_TYPES = ['motorcycle', 'car', 'van', 'bicycle', 'other'] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];

/**
 * Why: Driver active status controls both dispatch eligibility and live location privacy.
 * Leaving 'on_shift' clears the live coordinate snapshot on DriverProfile.
 */
export const DRIVER_ACTIVE_STATUSES = ['available', 'on_shift', 'offline', 'inactive'] as const;

export type DriverActiveStatus = (typeof DRIVER_ACTIVE_STATUSES)[number];

export const STOP_TYPES = ['pickup', 'dropoff'] as const;

export type StopType = (typeof STOP_TYPES)[number];

export const STOP_STATUSES = ['pending', 'arrived', 'completed', 'skipped', 'failed'] as const;

export type StopStatus = (typeof STOP_STATUSES)[number];

/**
 * Why: Proof of delivery starts with 'photo' in Slice 3 while keeping 'pin' and 'otp'
 * in the domain vocabulary so stronger verification lands later without breaking contracts.
 */
export const PROOF_TYPES = ['photo', 'pin', 'otp'] as const;

export type ProofType = (typeof PROOF_TYPES)[number];

/**
 * Why: Location sources distinguish simulated demo tracks from real foreground and
 * background GPS samples so the UI always labels simulation honestly.
 */
export const LOCATION_SOURCES = ['simulated', 'foreground', 'background'] as const;

export type LocationSource = (typeof LOCATION_SOURCES)[number];

export * from './adapters';
export * from './delivery-state-machine';
