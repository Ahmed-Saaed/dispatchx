import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  Delivery,
  DeliveryEvent,
  DriverActiveStatus,
  DriverLocation,
  DriverProfile,
  LocationSource,
  Prisma,
} from '@prisma/client';
import {
  applyVersionedDeliveryUpdate,
  recordDriverLocation,
  recordIdempotentDeliveryCommand,
  setDriverShiftStatus,
} from './delivery-persistence.helpers';
import { PrismaService } from './prisma.service';
import { TenantPrismaClient } from './tenant-prisma.client';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const DELIVERY_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_DELIVERY_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '44444444-4444-4444-8444-444444444444';
const DRIVER_PROFILE_ID = '55555555-5555-4555-8555-555555555555';
const IDEMPOTENCY_KEY = '66666666-6666-4666-8666-666666666666';

describe('applyVersionedDeliveryUpdate', () => {
  it('AC-5: increments version and returns the updated delivery when expectedVersion matches', async () => {
    // Arrange
    const updatedRow = { id: DELIVERY_ID, version: 1 } as Delivery;
    const tenantTx = {
      deliveries: {
        updateManyAndReturn: jest.fn().mockResolvedValue([updatedRow]),
        findById: jest.fn(),
      },
    } as unknown as TenantPrismaClient;

    // Act
    const result = await applyVersionedDeliveryUpdate(tenantTx, {
      deliveryId: DELIVERY_ID,
      expectedVersion: 0,
      data: { recipientLabel: 'Updated' },
    });

    // Assert
    expect(result).toBe(updatedRow);
    expect(tenantTx.deliveries.updateManyAndReturn).toHaveBeenCalledWith({
      where: { id: DELIVERY_ID, version: 0 },
      data: { recipientLabel: 'Updated', version: { increment: 1 } },
    });
  });

  it('AC-5: throws 404 NotFoundException when delivery does not exist in the organization', async () => {
    // Arrange
    const tenantTx = {
      deliveries: {
        updateManyAndReturn: jest.fn().mockResolvedValue([]),
        findById: jest.fn().mockResolvedValue(null),
      },
    } as unknown as TenantPrismaClient;

    // Act & Assert
    await expect(
      applyVersionedDeliveryUpdate(tenantTx, {
        deliveryId: DELIVERY_ID,
        expectedVersion: 0,
        data: { recipientLabel: 'Updated' },
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('AC-5: throws 409 ConflictException with currentVersion when expectedVersion is stale', async () => {
    // Arrange
    const tenantTx = {
      deliveries: {
        updateManyAndReturn: jest.fn().mockResolvedValue([]),
        findById: jest.fn().mockResolvedValue({ id: DELIVERY_ID, version: 4 }),
      },
    } as unknown as TenantPrismaClient;

    // Act
    let caught: unknown;
    try {
      await applyVersionedDeliveryUpdate(tenantTx, {
        deliveryId: DELIVERY_ID,
        expectedVersion: 2,
        data: { recipientLabel: 'Stale' },
      });
    } catch (err: unknown) {
      caught = err;
    }

    // Assert
    expect(caught).toBeInstanceOf(ConflictException);
    expect((caught as ConflictException).getResponse()).toMatchObject({ currentVersion: 4 });
  });

  it('AC-5: rejects malformed deliveryId with 400 BadRequestException', async () => {
    const tenantTx = {} as unknown as TenantPrismaClient;
    await expect(
      applyVersionedDeliveryUpdate(tenantTx, {
        deliveryId: 'not-a-uuid',
        data: { recipientLabel: 'Bad' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('recordIdempotentDeliveryCommand', () => {
  const idempotencyP2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.19.3',
    meta: { target: ['organization_id', 'actor_key', 'idempotency_key'] },
  });

  it('AC-4: replays existing delivery and event on outer P2002 for both user and system actors', async () => {
    // Arrange
    const existingEvent = {
      id: '77777777-7777-4777-8777-777777777777',
      deliveryId: DELIVERY_ID,
      eventType: 'delivery.auto_exception',
      actorKey: 'system',
    } as DeliveryEvent;
    const existingDelivery = { id: DELIVERY_ID, version: 1 } as Delivery;

    const findByIdempotencyKey = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingEvent);
    const prismaService = {
      runTenantTransaction: jest
        .fn()
        .mockRejectedValue(new ConflictException('conflict', { cause: idempotencyP2002 })),
      forOrganization: jest.fn().mockReturnValue({
        deliveryEvents: { findByIdempotencyKey },
        deliveries: { findById: jest.fn().mockResolvedValue(existingDelivery) },
      }),
    } as unknown as PrismaService;

    // Act
    const result = await recordIdempotentDeliveryCommand(
      prismaService,
      ORG_ID,
      {
        deliveryId: DELIVERY_ID,
        actorUserId: null,
        idempotencyKey: IDEMPOTENCY_KEY,
        eventType: 'delivery.auto_exception',
      },
      async () => {
        throw new Error('should not be reached');
      },
    );

    // Assert
    expect(result).toEqual({
      delivery: existingDelivery,
      event: existingEvent,
      replayed: true,
    });
  });

  it('AC-4: throws 409 ConflictException when an idempotency key is reused for a different deliveryId or eventType', async () => {
    // Arrange
    const existingEvent = {
      id: '77777777-7777-4777-8777-777777777777',
      deliveryId: OTHER_DELIVERY_ID,
      eventType: 'delivery.assigned',
      actorKey: ACTOR_ID,
    } as DeliveryEvent;

    const prismaService = {
      runTenantTransaction: jest
        .fn()
        .mockRejectedValue(new ConflictException('conflict', { cause: idempotencyP2002 })),
      forOrganization: jest.fn().mockReturnValue({
        deliveryEvents: { findByIdempotencyKey: jest.fn().mockResolvedValue(existingEvent) },
        deliveries: { findById: jest.fn() },
      }),
    } as unknown as PrismaService;

    // Act & Assert
    await expect(
      recordIdempotentDeliveryCommand(
        prismaService,
        ORG_ID,
        {
          deliveryId: DELIVERY_ID,
          actorUserId: ACTOR_ID,
          idempotencyKey: IDEMPOTENCY_KEY,
          eventType: 'delivery.assigned',
        },
        async () => {
          throw new Error('should not be reached');
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('AC-4: rethrows unrelated P2002 violations without treating them as idempotent replays', async () => {
    // Arrange
    const unrelatedP2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
      meta: { target: ['organization_id', 'reference_code'] },
    });
    const wrapped = new ConflictException('conflict', { cause: unrelatedP2002 });
    const findByIdempotencyKey = jest.fn().mockResolvedValue(null);
    const prismaService = {
      runTenantTransaction: jest.fn().mockRejectedValue(wrapped),
      forOrganization: jest.fn().mockReturnValue({
        deliveryEvents: { findByIdempotencyKey },
        deliveries: { findById: jest.fn() },
      }),
    } as unknown as PrismaService;

    // Act & Assert
    await expect(
      recordIdempotentDeliveryCommand(
        prismaService,
        ORG_ID,
        {
          deliveryId: DELIVERY_ID,
          actorUserId: ACTOR_ID,
          idempotencyKey: IDEMPOTENCY_KEY,
          eventType: 'delivery.created',
        },
        async () => {
          throw new Error('should not be reached');
        },
      ),
    ).rejects.toBe(wrapped);
    expect(findByIdempotencyKey).toHaveBeenCalledTimes(1);
  });

  it('AC-4 & AC-5: replays immediately via pre check without opening a transaction when retrying a versioned command', async () => {
    // Arrange
    const existingEvent = {
      id: '77777777-7777-4777-8777-777777777777',
      deliveryId: DELIVERY_ID,
      eventType: 'delivery.assigned',
      actorKey: ACTOR_ID,
      idempotencyKey: IDEMPOTENCY_KEY,
    } as DeliveryEvent;
    const existingDelivery = { id: DELIVERY_ID, version: 1 } as Delivery;
    const work = jest.fn();

    const prismaService = {
      runTenantTransaction: jest.fn(),
      forOrganization: jest.fn().mockReturnValue({
        deliveryEvents: { findByIdempotencyKey: jest.fn().mockResolvedValue(existingEvent) },
        deliveries: { findById: jest.fn().mockResolvedValue(existingDelivery) },
      }),
    } as unknown as PrismaService;

    // Act
    const result = await recordIdempotentDeliveryCommand(
      prismaService,
      ORG_ID,
      {
        deliveryId: DELIVERY_ID,
        actorUserId: ACTOR_ID,
        idempotencyKey: IDEMPOTENCY_KEY,
        eventType: 'delivery.assigned',
      },
      work,
    );

    // Assert: work and runTenantTransaction never ran, avoiding a false 409 on stale expectedVersion
    expect(result).toEqual({
      delivery: existingDelivery,
      event: existingEvent,
      replayed: true,
    });
    expect(prismaService.runTenantTransaction).not.toHaveBeenCalled();
    expect(work).not.toHaveBeenCalled();
  });

  it('AC-4 & AC-5: replays on a concurrent ConflictException race when the winning transaction just committed', async () => {
    // Arrange
    const existingEvent = {
      id: '77777777-7777-4777-8777-777777777777',
      deliveryId: DELIVERY_ID,
      eventType: 'delivery.assigned',
      actorKey: ACTOR_ID,
      idempotencyKey: IDEMPOTENCY_KEY,
    } as DeliveryEvent;
    const existingDelivery = { id: DELIVERY_ID, version: 1 } as Delivery;

    const findByIdempotencyKey = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingEvent);
    const prismaService = {
      runTenantTransaction: jest
        .fn()
        .mockRejectedValue(new ConflictException({ message: 'Stale version', currentVersion: 1 })),
      forOrganization: jest.fn().mockReturnValue({
        deliveryEvents: { findByIdempotencyKey },
        deliveries: { findById: jest.fn().mockResolvedValue(existingDelivery) },
      }),
    } as unknown as PrismaService;

    // Act
    const result = await recordIdempotentDeliveryCommand(
      prismaService,
      ORG_ID,
      {
        deliveryId: DELIVERY_ID,
        actorUserId: ACTOR_ID,
        idempotencyKey: IDEMPOTENCY_KEY,
        eventType: 'delivery.assigned',
      },
      async () => {
        throw new Error('simulated inside runTenantTransaction');
      },
    );

    // Assert
    expect(result).toEqual({
      delivery: existingDelivery,
      event: existingEvent,
      replayed: true,
    });
  });
});

describe('recordDriverLocation & setDriverShiftStatus', () => {
  it('AC-6: allows snapshot update at the exact +5 minute clock skew boundary and blocks +5 min 1 ms', async () => {
    // Arrange
    const serverTime = new Date('2026-12-20T00:00:00.000Z');
    const exactBoundary = new Date(serverTime.getTime() + 5 * 60 * 1000);
    const overBoundary = new Date(serverTime.getTime() + 5 * 60 * 1000 + 1);

    const createLocation = jest.fn().mockResolvedValue({
      id: '88888888-8888-4888-8888-888888888888',
      receivedAtServer: serverTime,
    } as DriverLocation);
    const updateManyProfiles = jest.fn().mockResolvedValue({ count: 1 });

    const tenantTx = {
      driverLocations: { create: createLocation },
      driverProfiles: { updateMany: updateManyProfiles },
    } as unknown as TenantPrismaClient;

    // Act
    const atBoundary = await recordDriverLocation(tenantTx, {
      driverProfileId: DRIVER_PROFILE_ID,
      lat: 30.04,
      lng: 31.23,
      accuracyM: 10,
      capturedAtDevice: exactBoundary,
      isSimulated: false,
      source: LocationSource.foreground,
    });
    const pastBoundary = await recordDriverLocation(tenantTx, {
      driverProfileId: DRIVER_PROFILE_ID,
      lat: 30.05,
      lng: 31.24,
      accuracyM: 10,
      capturedAtDevice: overBoundary,
      isSimulated: false,
      source: LocationSource.foreground,
    });

    // Assert
    expect(atBoundary.snapshotUpdated).toBe(true);
    expect(pastBoundary.snapshotUpdated).toBe(false);
    expect(updateManyProfiles).toHaveBeenCalledTimes(1);
    expect(updateManyProfiles).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: DRIVER_PROFILE_ID,
          activeStatus: DriverActiveStatus.on_shift,
        }),
      }),
    );
  });

  it('AC-6: clears live location snapshot when leaving on_shift and preserves it when entering on_shift', async () => {
    // Arrange
    const updateById = jest.fn().mockResolvedValue({ id: DRIVER_PROFILE_ID } as DriverProfile);
    const tenantTx = {
      driverProfiles: { updateById },
    } as unknown as TenantPrismaClient;

    // Act
    await setDriverShiftStatus(tenantTx, {
      driverProfileId: DRIVER_PROFILE_ID,
      activeStatus: DriverActiveStatus.on_shift,
    });
    await setDriverShiftStatus(tenantTx, {
      driverProfileId: DRIVER_PROFILE_ID,
      activeStatus: DriverActiveStatus.offline,
    });

    // Assert
    expect(updateById).toHaveBeenNthCalledWith(1, DRIVER_PROFILE_ID, {
      activeStatus: DriverActiveStatus.on_shift,
    });
    expect(updateById).toHaveBeenNthCalledWith(2, DRIVER_PROFILE_ID, {
      activeStatus: DriverActiveStatus.offline,
      lastLat: null,
      lastLng: null,
      lastAccuracyM: null,
      lastLocationCapturedAt: null,
      lastLocationReceivedAt: null,
      lastLocationIsSimulated: false,
    });
  });
});
