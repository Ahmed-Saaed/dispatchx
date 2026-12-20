import {
  DeliveryEventSource,
  DeliveryPriority,
  DeliveryStatus,
  DriverActiveStatus,
  Locale,
  PrismaClient,
  StopStatus,
  StopType,
  UserRole,
  VehicleType,
} from '@prisma/client';

/**
 * Why: Deterministic Northstar Courier demo seed (Spec 0002, AC-9).
 * Repeated runs are strictly idempotent: reference entities upsert by natural keys or
 * fixed UUIDs, and Delivery / DeliveryStop / DeliveryEvent upserts use `update: {}` so
 * live demo mutations are never silently overwritten or desynced from DeliveryEvent history.
 * Demo users start with passwordHash: null until Feature 5 installs argon2.
 */

const SEED_IDS = {
  vehicleVan01: '10000000-0000-4000-8000-000000000101',
  vehicleMoto02: '10000000-0000-4000-8000-000000000102',
  eventNs1001Created: '20000000-0000-4000-8000-000000001001',
  eventNs1002Assigned: '20000000-0000-4000-8000-000000001002',
  eventNs1003EnRoute: '20000000-0000-4000-8000-000000001003',
} as const;

export async function seedNorthstarCourier(prisma: PrismaClient): Promise<{
  organizationId: string;
  deliveriesCount: number;
}> {
  const organization = await prisma.organization.upsert({
    where: { slug: 'northstar-courier' },
    update: {
      name: 'Northstar Courier',
      defaultTimezone: 'Africa/Cairo',
      locationRetentionDays: 30,
    },
    create: {
      name: 'Northstar Courier',
      slug: 'northstar-courier',
      defaultTimezone: 'Africa/Cairo',
      locationRetentionDays: 30,
    },
  });

  const userSpecs: ReadonlyArray<{
    email: string;
    displayName: string;
    role: UserRole;
    preferredLocale: Locale;
  }> = [
    {
      email: 'dispatcher@northstar.demo',
      displayName: 'Nadia Hassan',
      role: UserRole.dispatcher,
      preferredLocale: Locale.en,
    },
    {
      email: 'manager@northstar.demo',
      displayName: 'Tariq El-Masry',
      role: UserRole.operations_manager,
      preferredLocale: Locale.en,
    },
    {
      email: 'driver1@northstar.demo',
      displayName: 'Karim Mansour',
      role: UserRole.driver,
      preferredLocale: Locale.ar,
    },
    {
      email: 'driver2@northstar.demo',
      displayName: 'Omar Farouk',
      role: UserRole.driver,
      preferredLocale: Locale.en,
    },
  ];

  const usersByEmail = new Map<string, { id: string }>();

  for (const spec of userSpecs) {
    const user = await prisma.user.upsert({
      where: { email: spec.email },
      update: {
        displayName: spec.displayName,
        preferredLocale: spec.preferredLocale,
      },
      create: {
        email: spec.email,
        displayName: spec.displayName,
        passwordHash: null,
        preferredLocale: spec.preferredLocale,
      },
    });
    usersByEmail.set(spec.email, user);

    await prisma.membership.upsert({
      where: {
        organizationId_userId: {
          organizationId: organization.id,
          userId: user.id,
        },
      },
      update: {
        role: spec.role,
      },
      create: {
        organizationId: organization.id,
        userId: user.id,
        role: spec.role,
      },
    });
  }

  const dispatcherUser = usersByEmail.get('dispatcher@northstar.demo')!;
  const driver1User = usersByEmail.get('driver1@northstar.demo')!;
  const driver2User = usersByEmail.get('driver2@northstar.demo')!;

  const van01 = await prisma.vehicle.upsert({
    where: {
      organizationId_id: {
        organizationId: organization.id,
        id: SEED_IDS.vehicleVan01,
      },
    },
    update: {
      label: 'Northstar Van 01',
      type: VehicleType.van,
      plateNumber: 'CAI-4821',
    },
    create: {
      id: SEED_IDS.vehicleVan01,
      organizationId: organization.id,
      label: 'Northstar Van 01',
      type: VehicleType.van,
      plateNumber: 'CAI-4821',
    },
  });

  const moto02 = await prisma.vehicle.upsert({
    where: {
      organizationId_id: {
        organizationId: organization.id,
        id: SEED_IDS.vehicleMoto02,
      },
    },
    update: {
      label: 'Northstar Moto 02',
      type: VehicleType.motorcycle,
      plateNumber: 'CAI-9104',
    },
    create: {
      id: SEED_IDS.vehicleMoto02,
      organizationId: organization.id,
      label: 'Northstar Moto 02',
      type: VehicleType.motorcycle,
      plateNumber: 'CAI-9104',
    },
  });

  const driver1Profile = await prisma.driverProfile.upsert({
    where: {
      organizationId_userId: {
        organizationId: organization.id,
        userId: driver1User.id,
      },
    },
    update: {
      vehicleId: van01.id,
    },
    create: {
      organizationId: organization.id,
      userId: driver1User.id,
      vehicleId: van01.id,
      activeStatus: DriverActiveStatus.on_shift,
    },
  });

  const driver2Profile = await prisma.driverProfile.upsert({
    where: {
      organizationId_userId: {
        organizationId: organization.id,
        userId: driver2User.id,
      },
    },
    update: {
      vehicleId: moto02.id,
    },
    create: {
      organizationId: organization.id,
      userId: driver2User.id,
      vehicleId: moto02.id,
      activeStatus: DriverActiveStatus.available,
    },
  });

  const deliverySpecs: ReadonlyArray<{
    referenceCode: string;
    recipientLabel: string;
    destinationAddress: string;
    destinationLat: number;
    destinationLng: number;
    priority: DeliveryPriority;
    status: DeliveryStatus;
    assignedDriverId: string | null;
    eventIdempotencyKey: string;
    eventType: string;
    eventFromStatus: DeliveryStatus | null;
    eventSource: DeliveryEventSource;
    eventActorUserId: string;
  }> = [
    {
      referenceCode: 'NS-1001',
      recipientLabel: 'Maadi Pharmacy',
      destinationAddress: 'Road 9, Maadi, Cairo',
      destinationLat: 29.9602,
      destinationLng: 31.2569,
      priority: DeliveryPriority.normal,
      status: DeliveryStatus.queued,
      assignedDriverId: null,
      eventIdempotencyKey: SEED_IDS.eventNs1001Created,
      eventType: 'delivery.created',
      eventFromStatus: null,
      eventSource: DeliveryEventSource.dispatcher,
      eventActorUserId: dispatcherUser.id,
    },
    {
      referenceCode: 'NS-1002',
      recipientLabel: 'Zamalek Bookshop',
      destinationAddress: '26th of July Corridor, Zamalek, Cairo',
      destinationLat: 30.0609,
      destinationLng: 31.2197,
      priority: DeliveryPriority.high,
      status: DeliveryStatus.assigned,
      assignedDriverId: driver2Profile.id,
      eventIdempotencyKey: SEED_IDS.eventNs1002Assigned,
      eventType: 'delivery.assigned',
      eventFromStatus: DeliveryStatus.queued,
      eventSource: DeliveryEventSource.dispatcher,
      eventActorUserId: dispatcherUser.id,
    },
    {
      referenceCode: 'NS-1003',
      recipientLabel: 'Nasr City Medical Lab',
      destinationAddress: 'Abbas El Akkad St, Nasr City, Cairo',
      destinationLat: 30.0561,
      destinationLng: 31.3301,
      priority: DeliveryPriority.urgent,
      status: DeliveryStatus.en_route,
      assignedDriverId: driver1Profile.id,
      eventIdempotencyKey: SEED_IDS.eventNs1003EnRoute,
      eventType: 'delivery.en_route',
      eventFromStatus: DeliveryStatus.accepted,
      eventSource: DeliveryEventSource.driver,
      eventActorUserId: driver1User.id,
    },
  ];

  for (const spec of deliverySpecs) {
    // Why: Empty `update: {}` preserves any state transitions made during live demos
    // so re running the seed never desyncs Delivery.status from DeliveryEvent history.
    const delivery = await prisma.delivery.upsert({
      where: {
        organizationId_referenceCode: {
          organizationId: organization.id,
          referenceCode: spec.referenceCode,
        },
      },
      update: {},
      create: {
        organizationId: organization.id,
        referenceCode: spec.referenceCode,
        recipientLabel: spec.recipientLabel,
        destinationAddress: spec.destinationAddress,
        destinationLat: spec.destinationLat,
        destinationLng: spec.destinationLng,
        priority: spec.priority,
        status: spec.status,
        assignedDriverId: spec.assignedDriverId,
        createdByUserId: dispatcherUser.id,
      },
    });

    await prisma.deliveryStop.upsert({
      where: {
        organizationId_deliveryId_sequence: {
          organizationId: organization.id,
          deliveryId: delivery.id,
          sequence: 1,
        },
      },
      update: {},
      create: {
        organizationId: organization.id,
        deliveryId: delivery.id,
        sequence: 1,
        stopType: StopType.dropoff,
        address: spec.destinationAddress,
        lat: spec.destinationLat,
        lng: spec.destinationLng,
        status: StopStatus.pending,
      },
    });

    await prisma.deliveryEvent.upsert({
      where: {
        organizationId_actorKey_idempotencyKey: {
          organizationId: organization.id,
          actorKey: spec.eventActorUserId,
          idempotencyKey: spec.eventIdempotencyKey,
        },
      },
      update: {},
      create: {
        organizationId: organization.id,
        deliveryId: delivery.id,
        actorUserId: spec.eventActorUserId,
        actorKey: spec.eventActorUserId,
        eventType: spec.eventType,
        fromStatus: spec.eventFromStatus,
        toStatus: spec.status,
        source: spec.eventSource,
        idempotencyKey: spec.eventIdempotencyKey,
      },
    });
  }

  return {
    organizationId: organization.id,
    deliveriesCount: deliverySpecs.length,
  };
}
