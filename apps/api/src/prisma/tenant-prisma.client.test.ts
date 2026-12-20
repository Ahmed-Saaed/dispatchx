import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaExecutor, TenantPrismaClient, assertValidUuid } from './tenant-prisma.client';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const RECORD_ID = '33333333-3333-4333-8333-333333333333';

describe('assertValidUuid', () => {
  it('AC-9: accepts standard lowercase and uppercase UUIDs', () => {
    expect(() => assertValidUuid(ORG_A_ID, 'organizationId')).not.toThrow();
    expect(() => assertValidUuid(ORG_A_ID.toUpperCase(), 'organizationId')).not.toThrow();
  });

  it('AC-9: rejects empty, malformed, and SQL injection style strings with 400 BadRequestException', () => {
    expect(() => assertValidUuid('', 'organizationId')).toThrow(BadRequestException);
    expect(() => assertValidUuid('not-a-uuid', 'organizationId')).toThrow(BadRequestException);
    expect(() => assertValidUuid("' OR 1=1 --", 'organizationId')).toThrow(BadRequestException);
  });
});

describe('TenantPrismaClient', () => {
  function createMockExecutor() {
    const executor = {
      organization: { findUnique: jest.fn() },
      delivery: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        updateManyAndReturn: jest.fn(),
      },
      deliveryEvent: {
        findUnique: jest.fn(),
      },
      driverLocation: {
        deleteMany: jest.fn(),
      },
      $queryRaw: jest.fn(),
    };
    return executor;
  }

  it('AC-9: rejects construction with an invalid organizationId', () => {
    const executor = createMockExecutor();
    expect(() => new TenantPrismaClient(executor as unknown as PrismaExecutor, 'bad-id')).toThrow(
      BadRequestException,
    );
  });

  it('AC-2: overrides any caller supplied organizationId in where filters to prevent tenant escape', async () => {
    // Arrange
    const executor = createMockExecutor();
    executor.delivery.findMany.mockResolvedValue([]);
    const tenant = new TenantPrismaClient(executor as unknown as PrismaExecutor, ORG_A_ID);

    // Act: even if a buggy caller passes ORG_B_ID in where, the wrapper must force ORG_A_ID.
    await tenant.deliveries.findMany({ where: { organizationId: ORG_B_ID, status: 'queued' } });

    // Assert
    expect(executor.delivery.findMany).toHaveBeenCalledWith({
      where: { organizationId: ORG_A_ID, status: 'queued' },
    });
  });

  it('AC-2: scopes composite findById and rejects malformed record IDs before touching the database', async () => {
    // Arrange
    const executor = createMockExecutor();
    executor.delivery.findUnique.mockResolvedValue({ id: RECORD_ID, organizationId: ORG_A_ID });
    const tenant = new TenantPrismaClient(executor as unknown as PrismaExecutor, ORG_A_ID);

    // Act
    await tenant.deliveries.findById(RECORD_ID);

    // Assert
    expect(executor.delivery.findUnique).toHaveBeenCalledWith({
      where: { organizationId_id: { organizationId: ORG_A_ID, id: RECORD_ID } },
    });
    expect(() => tenant.deliveries.findById('invalid-id')).toThrow(BadRequestException);
  });

  it('AC-2: injects organizationId into create and deleteMany calls', async () => {
    // Arrange
    const executor = createMockExecutor();
    executor.delivery.create.mockResolvedValue({ id: RECORD_ID });
    executor.driverLocation.deleteMany.mockResolvedValue({ count: 5 });
    const tenant = new TenantPrismaClient(executor as unknown as PrismaExecutor, ORG_A_ID);
    const cutoff = new Date('2026-11-01T00:00:00.000Z');

    // Act
    await tenant.deliveries.create({
      referenceCode: 'NS-2001',
      recipientLabel: 'Customer',
      destinationAddress: 'Cairo',
      destinationLat: 30.04,
      destinationLng: 31.23,
      createdByUserId: RECORD_ID,
    });
    await tenant.driverLocations.deleteMany({ receivedAtServer: { lt: cutoff } });

    // Assert
    expect(executor.delivery.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ organizationId: ORG_A_ID, referenceCode: 'NS-2001' }),
    });
    expect(executor.driverLocation.deleteMany).toHaveBeenCalledWith({
      where: { receivedAtServer: { lt: cutoff }, organizationId: ORG_A_ID },
    });
  });

  it('AC-2 & AC-9: passes the bound organizationId explicitly into raw SQL builders and getOrganization', async () => {
    // Arrange
    const executor = createMockExecutor();
    executor.organization.findUnique.mockResolvedValue({ id: ORG_A_ID });
    executor.$queryRaw.mockResolvedValue([{ count: 1 }]);
    const tenant = new TenantPrismaClient(executor as unknown as PrismaExecutor, ORG_A_ID);

    // Act
    await tenant.getOrganization();
    await tenant.queryRaw(
      (orgId) => Prisma.sql`SELECT count(*) FROM deliveries WHERE organization_id = ${orgId}::uuid`,
    );

    // Assert
    expect(executor.organization.findUnique).toHaveBeenCalledWith({ where: { id: ORG_A_ID } });
    expect(executor.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('AC-2: strips organizationId and id from update payloads at runtime and maps P2025/P2002 on direct writes', async () => {
    // Arrange
    const updateMock = jest.fn().mockResolvedValue({ id: RECORD_ID });
    const p2025 = new Prisma.PrismaClientKnownRequestError('Record not found', {
      code: 'P2025',
      clientVersion: '6.19.3',
    });
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
      meta: { target: ['organization_id', 'reference_code'] },
    });
    const executor = {
      driverProfile: {
        update: updateMock,
        create: jest.fn().mockRejectedValue(p2002),
      },
    } as unknown as PrismaExecutor;
    const tenant = new TenantPrismaClient(executor, ORG_A_ID);

    // Act: simulate width subtyped object carrying organizationId and id
    const dirtyPatch = {
      activeStatus: 'offline',
      organizationId: ORG_B_ID,
      id: ORG_B_ID,
    } as Record<string, unknown>;
    await tenant.driverProfiles.updateById(
      RECORD_ID,
      dirtyPatch as unknown as Parameters<typeof tenant.driverProfiles.updateById>[1],
    );

    // Assert: organizationId and id were stripped before Prisma received data
    expect(updateMock).toHaveBeenCalledWith({
      where: { organizationId_id: { organizationId: ORG_A_ID, id: RECORD_ID } },
      data: { activeStatus: 'offline' },
    });

    // Missing/cross-tenant P2025 maps to 404 NotFoundException
    updateMock.mockRejectedValueOnce(p2025);
    await expect(
      tenant.driverProfiles.updateById(RECORD_ID, { activeStatus: 'offline' }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Non-transactional create P2002 maps to 409 ConflictException without leaking target
    await expect(tenant.driverProfiles.create({ userId: RECORD_ID })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
