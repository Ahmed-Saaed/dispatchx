import { describe, expect, it } from 'vitest';
import {
  DELIVERY_PRIORITIES,
  DELIVERY_STATUSES,
  DRIVER_ACTIVE_STATUSES,
  LOCALES,
  LOCATION_SOURCES,
  PROOF_TYPES,
  STOP_STATUSES,
  STOP_TYPES,
  USER_ROLES,
  VEHICLE_TYPES,
} from './index';

describe('@dispatchx/domain constants', () => {
  it('exposes all nine delivery lifecycle statuses without duplicates', () => {
    // Arrange & Act
    const unique = new Set(DELIVERY_STATUSES);

    // Assert: PRD section 7 requires these exact nine states as the shared domain vocabulary.
    expect(unique.size).toBe(DELIVERY_STATUSES.length);
    expect(DELIVERY_STATUSES).toEqual([
      'queued',
      'assigned',
      'accepted',
      'en_route',
      'arrived',
      'delivered',
      'failed',
      'exception',
      'cancelled',
    ]);
  });

  it('exposes the three operational user roles without duplicates', () => {
    // Arrange & Act
    const unique = new Set(USER_ROLES);

    // Assert
    expect(unique.size).toBe(3);
    expect(USER_ROLES).toEqual(['dispatcher', 'driver', 'operations_manager']);
  });

  it('AC-1 & AC-3: exposes locales, priorities, vehicle types, and driver statuses matching Prisma enums', () => {
    // Arrange & Act & Assert
    expect(LOCALES).toEqual(['en', 'ar']);
    expect(DELIVERY_PRIORITIES).toEqual(['low', 'normal', 'high', 'urgent']);
    expect(VEHICLE_TYPES).toEqual(['motorcycle', 'car', 'van', 'bicycle', 'other']);
    expect(DRIVER_ACTIVE_STATUSES).toEqual(['available', 'on_shift', 'offline', 'inactive']);
  });

  it('AC-1, AC-6 & AC-7: exposes stop enums, extensible proof types, and honest location sources without duplicates', () => {
    // Arrange & Act & Assert
    expect(STOP_TYPES).toEqual(['pickup', 'dropoff']);
    expect(STOP_STATUSES).toEqual(['pending', 'arrived', 'completed', 'skipped', 'failed']);
    expect(PROOF_TYPES).toEqual(['photo', 'pin', 'otp']);
    expect(LOCATION_SOURCES).toEqual(['simulated', 'foreground', 'background']);
    expect(new Set(LOCATION_SOURCES).size).toBe(LOCATION_SOURCES.length);
  });
});
