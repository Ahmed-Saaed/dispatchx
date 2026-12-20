import { Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { getEnv } from '../config/env';
import { runWithPrismaErrorMapping } from './prisma-error.util';
import { TenantPrismaClient, assertValidUuid } from './tenant-prisma.client';

/**
 * Why: Encapsulates PrismaClient lifecycle and tenant scoped access in one injectable
 * service. When DATABASE_URL is unset during scaffold health checks, checkConnection()
 * returns 'not_configured', while any tenant query fails loudly with 503.
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  private client: PrismaClient | null = null;

  private getClient(): PrismaClient | null {
    const { DATABASE_URL } = getEnv();
    if (!DATABASE_URL) {
      return null;
    }
    if (!this.client) {
      this.client = new PrismaClient();
    }
    return this.client;
  }

  /**
   * Why: Fails closed with HTTP 503 when DATABASE_URL is missing so operational routes
   * never crash with an unhandled null dereference.
   */
  getRequiredClient(): PrismaClient {
    const client = this.getClient();
    if (!client) {
      throw new ServiceUnavailableException('Database is not configured.');
    }
    return client;
  }

  /**
   * Why: Forces every tenant query to supply a validated organizationId up front,
   * returning a thin typed wrapper that injects organizationId into all delegates.
   */
  forOrganization(organizationId: string): TenantPrismaClient {
    assertValidUuid(organizationId, 'organizationId');
    return new TenantPrismaClient(this.getRequiredClient(), organizationId);
  }

  /**
   * Why: Wraps interactive PostgreSQL transactions in a TenantPrismaClient so multi table
   * state transitions (Delivery + DeliveryEvent + RealtimeOutbox) stay atomic and tenant
   * scoped, while mapping unhandled unique (P2002), foreign key (P2003), and missing
   * record (P2025) violations to clean HTTP errors with the original error on `cause`.
   */
  async runTenantTransaction<T>(
    organizationId: string,
    fn: (tenantTx: TenantPrismaClient) => Promise<T>,
  ): Promise<T> {
    assertValidUuid(organizationId, 'organizationId');
    const client = this.getRequiredClient();

    return runWithPrismaErrorMapping(() =>
      client.$transaction(async (tx) => {
        const tenantTx = new TenantPrismaClient(tx, organizationId);
        return fn(tenantTx);
      }),
    );
  }

  async checkConnection(): Promise<'connected' | 'not_configured' | 'unreachable'> {
    const client = this.getClient();
    if (!client) {
      return 'not_configured';
    }
    try {
      // Why: SELECT 1 wakes Neon scale to zero computes and verifies live DB reachability.
      await client.$queryRaw`SELECT 1`;
      return 'connected';
    } catch {
      return 'unreachable';
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.$disconnect();
    }
  }
}
