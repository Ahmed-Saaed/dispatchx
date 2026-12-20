import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import * as envConfig from '../config/env';
import { PrismaService } from './prisma.service';

const ORG_ID = '11111111-1111-4111-8111-111111111111';

describe('PrismaService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('AC-9: returns not_configured from checkConnection and throws 503 from forOrganization when DATABASE_URL is unset', async () => {
    // Arrange
    jest.spyOn(envConfig, 'getEnv').mockReturnValue({
      NODE_ENV: 'test',
      PORT: 3000,
      CORS_ORIGINS: 'http://localhost:5173',
      DATABASE_URL: undefined,
      DIRECT_URL: undefined,
    });
    const service = new PrismaService();

    // Act & Assert
    await expect(service.checkConnection()).resolves.toBe('not_configured');
    expect(() => service.forOrganization(ORG_ID)).toThrow(ServiceUnavailableException);
  });

  it('AC-9: rejects malformed organizationId with 400 before opening a client or transaction', async () => {
    // Arrange
    const service = new PrismaService();

    // Act & Assert
    expect(() => service.forOrganization('bad-uuid')).toThrow(BadRequestException);
    await expect(service.runTenantTransaction('bad-uuid', async () => 'ok')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('AC-2 & AC-9: maps unhandled Prisma P2002 to 409 ConflictException and preserves original Prisma error on cause', async () => {
    // Arrange
    const service = new PrismaService();
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
      meta: { target: ['organization_id', 'reference_code'] },
    });
    const fakeClient = {
      $transaction: jest.fn().mockRejectedValue(p2002),
    } as unknown as PrismaClient;
    jest.spyOn(service, 'getRequiredClient').mockReturnValue(fakeClient);

    // Act
    let caught: unknown;
    try {
      await service.runTenantTransaction(ORG_ID, async () => 'never');
    } catch (err: unknown) {
      caught = err;
    }

    // Assert
    expect(caught).toBeInstanceOf(ConflictException);
    expect((caught as ConflictException).cause).toBe(p2002);
    expect(JSON.stringify((caught as ConflictException).getResponse())).not.toContain(
      'reference_code',
    );
  });

  it('AC-2: maps unhandled Prisma P2025 record not found to 404 NotFoundException with cause preserved', async () => {
    // Arrange
    const service = new PrismaService();
    const p2025 = new Prisma.PrismaClientKnownRequestError('Record to update not found', {
      code: 'P2025',
      clientVersion: '6.19.3',
    });
    const fakeClient = {
      $transaction: jest.fn().mockRejectedValue(p2025),
    } as unknown as PrismaClient;
    jest.spyOn(service, 'getRequiredClient').mockReturnValue(fakeClient);

    // Act
    let caught: unknown;
    try {
      await service.runTenantTransaction(ORG_ID, async () => 'never');
    } catch (err: unknown) {
      caught = err;
    }

    // Assert
    expect(caught).toBeInstanceOf(NotFoundException);
    expect((caught as NotFoundException).cause).toBe(p2025);
  });

  it('AC-2: maps unhandled Prisma P2003 foreign key violation to 400 BadRequestException with cause preserved', async () => {
    // Arrange
    const service = new PrismaService();
    const p2003 = new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', {
      code: 'P2003',
      clientVersion: '6.19.3',
      meta: { field_name: 'deliveries_organization_id_assigned_driver_id_fkey' },
    });
    const fakeClient = {
      $transaction: jest.fn().mockRejectedValue(p2003),
    } as unknown as PrismaClient;
    jest.spyOn(service, 'getRequiredClient').mockReturnValue(fakeClient);

    // Act
    let caught: unknown;
    try {
      await service.runTenantTransaction(ORG_ID, async () => 'never');
    } catch (err: unknown) {
      caught = err;
    }

    // Assert
    expect(caught).toBeInstanceOf(BadRequestException);
    expect((caught as BadRequestException).cause).toBe(p2003);
  });
});
