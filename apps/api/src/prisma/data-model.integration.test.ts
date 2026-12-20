import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DeliveryEventSource,
  DeliveryStatus,
  DriverActiveStatus,
  LocationSource,
  Prisma,
  PrismaClient,
  ProofType,
  UserRole,
  VehicleType,
} from '@prisma/client';
import { seedNorthstarCourier } from './seed-northstar';
import * as envConfig from '../config/env';
import {
  PrismaService,
  applyVersionedDeliveryUpdate,
  recordDriverLocation,
  recordIdempotentDeliveryCommand,
  setDriverShiftStatus,
} from './index';

// Why: Load apps/api/.env via Node 22 built in loadEnvFile when running integration tests
// locally so DATABASE_URL is available without adding a runtime dotenv dependency.
const envFilePath = resolve(__dirname, '../../.env');
if (!process.env.DATABASE_URL && existsSync(envFilePath)) {
  process.loadEnvFile(envFilePath);
}

describe('DispatchX Data Model Integration (Spec 0002)', () => {
  let prisma: PrismaClient;
  let prismaService: PrismaService;
  const createdOrgIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL must be set to run PostgreSQL integration tests.');
    }
    prisma = new PrismaClient();
    prismaService = new PrismaService();
    await prisma.$connect();
  });

  afterAll(async () => {
    // Why: Clean up synthetic test organizations in reverse FK dependency order so
    // repeated test runs never pollute the Neon dev/test branch.
    for (const orgId of createdOrgIds) {
      await prisma.proofOfDelivery.deleteMany({ where: { organizationId: orgId } });
      await prisma.deliveryEvent.deleteMany({ where: { organizationId: orgId } });
      await prisma.deliveryStop.deleteMany({ where: { organizationId: orgId } });
      await prisma.driverLocation.deleteMany({ where: { organizationId: orgId } });
      await prisma.delivery.deleteMany({ where: { organizationId: orgId } });
      await prisma.driverProfile.deleteMany({ where: { organizationId: orgId } });
      await prisma.vehicle.deleteMany({ where: { organizationId: orgId } });
      await prisma.refreshToken.deleteMany({ where: { organizationId: orgId } });
      await prisma.organizationInvite.deleteMany({ where: { organizationId: orgId } });
      await prisma.devicePushToken.deleteMany({ where: { organizationId: orgId } });
      await prisma.realtimeOutbox.deleteMany({ where: { organizationId: orgId } });
      await prisma.membership.deleteMany({ where: { organizationId: orgId } });
      await prisma.organization.deleteMany({ where: { id: orgId } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prismaService.onModuleDestroy();
    await prisma.$disconnect();
  });

  async function createTestOrg(prefix: string) {
    const slug = `${prefix}-${randomUUID().slice(0, 8)}`.toLowerCase();
    const org = await prisma.organization.create({
      data: { name: `Org ${slug}`, slug },
    });
    createdOrgIds.push(org.id);
    return org;
  }

  async function createTestUser(prefix: string) {
    const email = `${prefix}-${randomUUID().slice(0, 8)}@test.dispatchx.local`.toLowerCase();
    const user = await prisma.user.create({
      data: { email, displayName: `Test ${prefix}` },
    });
    createdUserIds.push(user.id);
    return user;
  }

  it('AC-1 & AC-9: runs Northstar Courier seed idempotently without overwriting mutated deliveries', async () => {
    const first = await seedNorthstarCourier(prisma);
    const second = await seedNorthstarCourier(prisma);

    expect(first.organizationId).toBe(second.organizationId);

    const tenant = prismaService.forOrganization(first.organizationId);
    const org = await tenant.getOrganization();
    expect(org?.slug).toBe('northstar-courier');
    expect(org?.locationRetentionDays).toBe(30);

    const ns1001Before = await tenant.deliveries.findByReferenceCode('NS-1001');
    expect(ns1001Before).not.toBeNull();

    // Mutate recipientLabel temporarily, re-run seed, confirm seed does not overwrite it, then restore.
    const originalLabel = ns1001Before!.recipientLabel;
    await prisma.delivery.update({
      where: { organizationId_id: { organizationId: first.organizationId, id: ns1001Before!.id } },
      data: { recipientLabel: 'Mutated During Test' },
    });

    try {
      await seedNorthstarCourier(prisma);
      const ns1001After = await tenant.deliveries.findByReferenceCode('NS-1001');
      expect(ns1001After?.recipientLabel).toBe('Mutated During Test');
    } finally {
      await prisma.delivery.update({
        where: {
          organizationId_id: { organizationId: first.organizationId, id: ns1001Before!.id },
        },
        data: { recipientLabel: originalLabel },
      });
    }
  });

  it('AC-2: blocks cross organization foreign keys at the PostgreSQL layer', async () => {
    const orgA = await createTestOrg('tenant-a');
    const orgB = await createTestOrg('tenant-b');
    const dispatcherA = await createTestUser('disp-a');
    const driverUserB = await createTestUser('drv-b');

    await prisma.membership.create({
      data: { organizationId: orgA.id, userId: dispatcherA.id, role: UserRole.dispatcher },
    });
    await prisma.membership.create({
      data: { organizationId: orgB.id, userId: driverUserB.id, role: UserRole.driver },
    });

    const driverB = await prisma.driverProfile.create({
      data: { organizationId: orgB.id, userId: driverUserB.id },
    });

    // Attempting to attach Org B's DriverProfile to Org A's Delivery must fail with P2003.
    await expect(
      prisma.delivery.create({
        data: {
          organizationId: orgA.id,
          referenceCode: 'CROSS-001',
          recipientLabel: 'Isolated Recipient',
          destinationAddress: 'Cairo',
          destinationLat: 30.0444,
          destinationLng: 31.2357,
          createdByUserId: dispatcherA.id,
          assignedDriverId: driverB.id,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });

    // Attempting to create a RefreshToken in Org A for a user who is only a member of Org B fails.
    await expect(
      prisma.refreshToken.create({
        data: {
          organizationId: orgA.id,
          userId: driverUserB.id,
          tokenHash: `hash-${randomUUID()}`,
          familyId: randomUUID(),
          expiresAt: new Date(Date.now() + 3600_000),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });

    // Tenant wrapper also isolates reads across organizations.
    const deliveryA = await prismaService.forOrganization(orgA.id).deliveries.create({
      referenceCode: 'ISO-001',
      recipientLabel: 'Org A Customer',
      destinationAddress: 'Maadi, Cairo',
      destinationLat: 29.96,
      destinationLng: 31.25,
      createdByUserId: dispatcherA.id,
    });

    const crossRead = await prismaService
      .forOrganization(orgB.id)
      .deliveries.findById(deliveryA.id);
    expect(crossRead).toBeNull();
  });

  it('AC-3: supports multi org memberships and enforces lowercase email and slug CHECK constraints', async () => {
    const orgA = await createTestOrg('multi-a');
    const orgB = await createTestOrg('multi-b');
    const user = await createTestUser('multi-user');

    const memA = await prisma.membership.create({
      data: { organizationId: orgA.id, userId: user.id, role: UserRole.dispatcher },
    });
    const memB = await prisma.membership.create({
      data: { organizationId: orgB.id, userId: user.id, role: UserRole.driver },
    });

    expect(memA.role).toBe(UserRole.dispatcher);
    expect(memB.role).toBe(UserRole.driver);

    // Duplicate membership in the same org fails with P2002.
    await expect(
      prisma.membership.create({
        data: { organizationId: orgA.id, userId: user.id, role: UserRole.driver },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // Uppercase email fails PostgreSQL CHECK constraint.
    await expect(
      prisma.user.create({
        data: { email: `UPPER-${randomUUID().slice(0, 6)}@TEST.LOCAL`, displayName: 'Bad Case' },
      }),
    ).rejects.toThrow();

    // Uppercase slug fails PostgreSQL CHECK constraint.
    await expect(
      prisma.organization.create({
        data: { name: 'Bad Slug Org', slug: `Bad-Slug-${randomUUID().slice(0, 6)}` },
      }),
    ).rejects.toThrow();
  });

  it('AC-4: replays idempotent user and system commands cleanly outside aborted transactions and rejects mismatched reuse', async () => {
    const org = await createTestOrg('idem');
    const dispatcher = await createTestUser('idem-disp');
    await prisma.membership.create({
      data: { organizationId: org.id, userId: dispatcher.id, role: UserRole.dispatcher },
    });

    const tenant = prismaService.forOrganization(org.id);
    const delivery1 = await tenant.deliveries.create({
      referenceCode: 'IDEM-1',
      recipientLabel: 'Customer 1',
      destinationAddress: 'Cairo',
      destinationLat: 30.04,
      destinationLng: 31.23,
      createdByUserId: dispatcher.id,
    });
    const delivery2 = await tenant.deliveries.create({
      referenceCode: 'IDEM-2',
      recipientLabel: 'Customer 2',
      destinationAddress: 'Cairo',
      destinationLat: 30.05,
      destinationLng: 31.24,
      createdByUserId: dispatcher.id,
    });

    const userKey = randomUUID();
    const runUserCommand = (deliveryId: string, eventType: string) =>
      recordIdempotentDeliveryCommand(
        prismaService,
        org.id,
        {
          deliveryId,
          actorUserId: dispatcher.id,
          idempotencyKey: userKey,
          eventType,
        },
        async (tenantTx, actorKey) => {
          const updated = await applyVersionedDeliveryUpdate(tenantTx, {
            deliveryId,
            expectedVersion: 0,
            data: { status: DeliveryStatus.cancelled },
          });
          const event = await tenantTx.deliveryEvents.create({
            deliveryId,
            actorUserId: dispatcher.id,
            actorKey,
            eventType,
            fromStatus: DeliveryStatus.queued,
            toStatus: DeliveryStatus.cancelled,
            source: DeliveryEventSource.dispatcher,
            idempotencyKey: userKey,
          });
          return { delivery: updated, event };
        },
      );

    const first = await runUserCommand(delivery1.id, 'delivery.cancelled');
    expect(first.replayed).toBe(false);
    expect(first.delivery.version).toBe(1);

    // Retry with identical key returns original event without bumping version again.
    const replay = await runUserCommand(delivery1.id, 'delivery.cancelled');
    expect(replay.replayed).toBe(true);
    expect(replay.event.id).toBe(first.event.id);
    expect(replay.delivery.version).toBe(1);

    // Reusing the same key for a different delivery throws 409 ConflictException.
    await expect(runUserCommand(delivery2.id, 'delivery.cancelled')).rejects.toBeInstanceOf(
      ConflictException,
    );

    // Reusing the same key for a different eventType throws 409 ConflictException.
    await expect(runUserCommand(delivery1.id, 'delivery.assigned')).rejects.toBeInstanceOf(
      ConflictException,
    );

    // System command (actorUserId: null, actorKey: 'system') also replays cleanly.
    const systemKey = randomUUID();
    const runSystemCommand = () =>
      recordIdempotentDeliveryCommand(
        prismaService,
        org.id,
        {
          deliveryId: delivery2.id,
          actorUserId: null,
          idempotencyKey: systemKey,
          eventType: 'delivery.auto_exception',
        },
        async (tenantTx, actorKey) => {
          const updated = await applyVersionedDeliveryUpdate(tenantTx, {
            deliveryId: delivery2.id,
            data: { status: DeliveryStatus.exception },
          });
          const event = await tenantTx.deliveryEvents.create({
            deliveryId: delivery2.id,
            actorUserId: null,
            actorKey,
            eventType: 'delivery.auto_exception',
            fromStatus: DeliveryStatus.queued,
            toStatus: DeliveryStatus.exception,
            source: DeliveryEventSource.system,
            idempotencyKey: systemKey,
          });
          return { delivery: updated, event };
        },
      );

    const sysFirst = await runSystemCommand();
    const sysReplay = await runSystemCommand();
    expect(sysFirst.replayed).toBe(false);
    expect(sysReplay.replayed).toBe(true);
    expect(sysReplay.event.actorKey).toBe('system');
    expect(sysReplay.delivery.version).toBe(1);
  });

  it('AC-5: enforces optimistic concurrency distinguishing 409 Conflict (with currentVersion) from 404 NotFound', async () => {
    const orgA = await createTestOrg('occ-a');
    const orgB = await createTestOrg('occ-b');
    const dispatcherA = await createTestUser('occ-disp');
    await prisma.membership.create({
      data: { organizationId: orgA.id, userId: dispatcherA.id, role: UserRole.dispatcher },
    });

    const delivery = await prismaService.forOrganization(orgA.id).deliveries.create({
      referenceCode: 'OCC-1',
      recipientLabel: 'Concurrency Target',
      destinationAddress: 'Cairo',
      destinationLat: 30.04,
      destinationLng: 31.23,
      createdByUserId: dispatcherA.id,
    });

    expect(delivery.version).toBe(0);

    // First update at version 0 succeeds and bumps version to 1.
    const updated = await prismaService.runTenantTransaction(orgA.id, (tx) =>
      applyVersionedDeliveryUpdate(tx, {
        deliveryId: delivery.id,
        expectedVersion: 0,
        data: { recipientLabel: 'Winner Update' },
      }),
    );
    expect(updated.version).toBe(1);

    // Second update with stale expectedVersion 0 throws 409 with currentVersion: 1.
    let staleError: unknown;
    try {
      await prismaService.runTenantTransaction(orgA.id, (tx) =>
        applyVersionedDeliveryUpdate(tx, {
          deliveryId: delivery.id,
          expectedVersion: 0,
          data: { recipientLabel: 'Stale Update' },
        }),
      );
    } catch (err: unknown) {
      staleError = err;
    }

    expect(staleError).toBeInstanceOf(ConflictException);
    const response = (staleError as ConflictException).getResponse() as { currentVersion?: number };
    expect(response.currentVersion).toBe(1);

    // Cross tenant or missing delivery throws 404 NotFoundException.
    await expect(
      prismaService.runTenantTransaction(orgB.id, (tx) =>
        applyVersionedDeliveryUpdate(tx, {
          deliveryId: delivery.id,
          expectedVersion: 1,
          data: { recipientLabel: 'Cross Org Attempt' },
        }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    await expect(
      prismaService.runTenantTransaction(orgA.id, (tx) =>
        applyVersionedDeliveryUpdate(tx, {
          deliveryId: randomUUID(),
          expectedVersion: 0,
          data: { recipientLabel: 'Missing Delivery' },
        }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('AC-6: enforces coordinate CHECKs, monotonic/clock-skew GPS snapshot guards, and shift end clearing', async () => {
    const org = await createTestOrg('gps');
    const driverUser = await createTestUser('gps-drv');
    await prisma.membership.create({
      data: { organizationId: org.id, userId: driverUser.id, role: UserRole.driver },
    });
    const driverProfile = await prisma.driverProfile.create({
      data: {
        organizationId: org.id,
        userId: driverUser.id,
        activeStatus: DriverActiveStatus.on_shift,
      },
    });

    // Invalid latitude (> 90) fails CHECK constraint.
    await expect(
      prismaService.runTenantTransaction(org.id, (tx) =>
        recordDriverLocation(tx, {
          driverProfileId: driverProfile.id,
          lat: 95,
          lng: 31.23,
          accuracyM: 10,
          capturedAtDevice: new Date(),
          isSimulated: false,
          source: LocationSource.foreground,
        }),
      ),
    ).rejects.toThrow();

    // NaN accuracy fails CHECK constraint.
    await expect(
      prisma.$executeRaw`
        INSERT INTO "driver_locations" (
          "organization_id", "driver_profile_id", "lat", "lng", "accuracy_m",
          "captured_at_device", "is_simulated", "source"
        ) VALUES (
          ${org.id}::uuid, ${driverProfile.id}::uuid, 30.04, 31.23, 'NaN'::float8,
          now(), false, 'foreground'::"LocationSource"
        )
      `,
    ).rejects.toThrow();

    // Mismatched simulated source and isSimulated flag fails CHECK constraint.
    await expect(
      prismaService.runTenantTransaction(org.id, (tx) =>
        recordDriverLocation(tx, {
          driverProfileId: driverProfile.id,
          lat: 30.04,
          lng: 31.23,
          accuracyM: 8,
          capturedAtDevice: new Date(),
          isSimulated: false,
          source: LocationSource.simulated,
        }),
      ),
    ).rejects.toThrow();

    // Valid sample updates DriverProfile.last* snapshot.
    const t0 = new Date(Date.now() - 10_000);
    const valid = await prismaService.runTenantTransaction(org.id, (tx) =>
      recordDriverLocation(tx, {
        driverProfileId: driverProfile.id,
        lat: 30.0444,
        lng: 31.2357,
        accuracyM: 12,
        capturedAtDevice: t0,
        isSimulated: true,
        source: LocationSource.simulated,
      }),
    );
    expect(valid.snapshotUpdated).toBe(true);

    // Older out of order sample inserts history but does NOT overwrite snapshot.
    const older = await prismaService.runTenantTransaction(org.id, (tx) =>
      recordDriverLocation(tx, {
        driverProfileId: driverProfile.id,
        lat: 29.99,
        lng: 31.11,
        accuracyM: 15,
        capturedAtDevice: new Date(t0.getTime() - 60_000),
        isSimulated: true,
        source: LocationSource.simulated,
      }),
    );
    expect(older.snapshotUpdated).toBe(false);

    // +2 hour future skewed sample inserts history but does NOT poison snapshot.
    const skewed = await prismaService.runTenantTransaction(org.id, (tx) =>
      recordDriverLocation(tx, {
        driverProfileId: driverProfile.id,
        lat: 31.0,
        lng: 32.0,
        accuracyM: 5,
        capturedAtDevice: new Date(Date.now() + 2 * 60 * 60 * 1000),
        isSimulated: true,
        source: LocationSource.simulated,
      }),
    );
    expect(skewed.snapshotUpdated).toBe(false);

    const afterSamples = await prismaService
      .forOrganization(org.id)
      .driverProfiles.findById(driverProfile.id);
    expect(afterSamples?.lastLat).toBeCloseTo(30.0444, 4);
    expect(afterSamples?.lastLocationIsSimulated).toBe(true);

    // Ending shift clears live coordinates and resets lastLocationIsSimulated.
    const offShift = await prismaService.runTenantTransaction(org.id, (tx) =>
      setDriverShiftStatus(tx, {
        driverProfileId: driverProfile.id,
        activeStatus: DriverActiveStatus.offline,
      }),
    );
    expect(offShift.activeStatus).toBe(DriverActiveStatus.offline);
    expect(offShift.lastLat).toBeNull();
    expect(offShift.lastLng).toBeNull();
    expect(offShift.lastAccuracyM).toBeNull();
    expect(offShift.lastLocationCapturedAt).toBeNull();
    expect(offShift.lastLocationReceivedAt).toBeNull();
    expect(offShift.lastLocationIsSimulated).toBe(false);

    // A delayed GPS sample arriving after shift end still appends history but NEVER repopulates DriverProfile.last*.
    const lateSampleAfterShiftEnd = await prismaService.runTenantTransaction(org.id, (tx) =>
      recordDriverLocation(tx, {
        driverProfileId: driverProfile.id,
        lat: 30.05,
        lng: 31.24,
        accuracyM: 9,
        capturedAtDevice: new Date(),
        isSimulated: true,
        source: LocationSource.simulated,
      }),
    );
    expect(lateSampleAfterShiftEnd.snapshotUpdated).toBe(false);
    const stillOffShift = await prismaService
      .forOrganization(org.id)
      .driverProfiles.findById(driverProfile.id);
    expect(stillOffShift?.lastLat).toBeNull();
    expect(stillOffShift?.lastLocationReceivedAt).toBeNull();

    // Calling setDriverShiftStatus on a missing/cross-org driver returns 404 NotFoundException (P2025 mapped).
    await expect(
      prismaService.runTenantTransaction(org.id, (tx) =>
        setDriverShiftStatus(tx, {
          driverProfileId: randomUUID(),
          activeStatus: DriverActiveStatus.offline,
        }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('AC-7 & AC-8: supports 1:N extensible proofs (photo + pin) and blocks hard deletes via ON DELETE RESTRICT', async () => {
    const org = await createTestOrg('pod');
    const driverUser = await createTestUser('pod-drv');
    await prisma.membership.create({
      data: { organizationId: org.id, userId: driverUser.id, role: UserRole.driver },
    });

    const vehicle = await prisma.vehicle.create({
      data: { organizationId: org.id, label: 'Protected Van', type: VehicleType.van },
    });
    const driverProfile = await prisma.driverProfile.create({
      data: { organizationId: org.id, userId: driverUser.id, vehicleId: vehicle.id },
    });
    const delivery = await prisma.delivery.create({
      data: {
        organizationId: org.id,
        referenceCode: 'POD-1',
        recipientLabel: 'Heliopolis Clinic',
        destinationAddress: 'Heliopolis, Cairo',
        destinationLat: 30.09,
        destinationLng: 31.32,
        createdByUserId: driverUser.id,
        assignedDriverId: driverProfile.id,
      },
    });

    const tenant = prismaService.forOrganization(org.id);
    const photoKey = `orgs/${org.id}/deliveries/${delivery.id}/photo-1.jpg`;
    const photoProof = await tenant.proofsOfDelivery.create({
      deliveryId: delivery.id,
      uploadedByUserId: driverUser.id,
      proofType: ProofType.photo,
      objectKey: photoKey,
      contentType: 'image/jpeg',
      sizeBytes: 204800,
      recipientLabel: 'Dr. Samir',
      capturedAt: new Date(),
    });
    const pinProof = await tenant.proofsOfDelivery.create({
      deliveryId: delivery.id,
      uploadedByUserId: driverUser.id,
      proofType: ProofType.pin,
      objectKey: null,
      metadata: { pinVerified: true, attemptCount: 1 } as Prisma.InputJsonValue,
      capturedAt: new Date(),
    });

    expect(photoProof.proofType).toBe(ProofType.photo);
    expect(pinProof.proofType).toBe(ProofType.pin);

    // Duplicate objectKey within the same organization maps P2002 to 409 ConflictException.
    await expect(
      tenant.proofsOfDelivery.create({
        deliveryId: delivery.id,
        uploadedByUserId: driverUser.id,
        proofType: ProofType.photo,
        objectKey: photoKey,
        capturedAt: new Date(),
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Hard deleting a referenced DriverProfile or Vehicle is blocked by ON DELETE RESTRICT (P2003).
    await expect(
      prisma.driverProfile.delete({ where: { id: driverProfile.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(prisma.vehicle.delete({ where: { id: vehicle.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
  });

  it('AC-9: rejects malformed organizationId with 400 and fails closed with 503 when DATABASE_URL is unset', () => {
    expect(() => prismaService.forOrganization('not-a-uuid')).toThrow(BadRequestException);

    // Why: Spy on getEnv() rather than mutating process.env because @prisma/client reloads
    // apps/api/.env on module import. A fresh PrismaService with DATABASE_URL unset must
    // fail closed with 503 ServiceUnavailableException.
    const spy = jest.spyOn(envConfig, 'getEnv').mockReturnValue({
      ...envConfig.getEnv(),
      DATABASE_URL: undefined,
    });
    try {
      const unconfigured = new PrismaService();
      expect(() => unconfigured.forOrganization(randomUUID())).toThrow(ServiceUnavailableException);
    } finally {
      spy.mockRestore();
    }
  });
});
