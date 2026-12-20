import { BadRequestException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { runWithPrismaErrorMapping } from './prisma-error.util';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Why: Reject malformed UUIDs at the data access boundary with 400 BadRequestException
 * instead of letting PostgreSQL fail with an opaque syntax error.
 */
export function assertValidUuid(value: string, fieldName: string): void {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new BadRequestException(`Invalid UUID for ${fieldName}.`);
  }
}

/**
 * Why: TypeScript width subtyping allows non literal objects carrying extra properties
 * (such as organizationId or id) to pass Omit<..., 'organizationId'> at compile time.
 * Stripping them at runtime guarantees a tenant update can never rewrite tenant ownership.
 */
function sanitizeTenantUpdateData<T extends object>(data: T): T {
  const sanitized: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  delete sanitized['organizationId'];
  delete sanitized['id'];
  return sanitized as T;
}

export type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

/**
 * Why: Thin, typed tenant scoped wrapper around PrismaClient / TransactionClient.
 * Unlike per request client.$extends (which allocates new extension instances on every
 * request and breaks findUnique on composite keys), this wrapper binds organizationId
 * explicitly on every tenant query, composite key lookup, write mutation, and raw SQL
 * escape hatch, and maps Prisma P2002/P2003/P2025 errors consistently outside transactions.
 */
export class TenantPrismaClient {
  readonly organizationId: string;
  private readonly executor: PrismaExecutor;

  constructor(executor: PrismaExecutor, organizationId: string) {
    assertValidUuid(organizationId, 'organizationId');
    this.executor = executor;
    this.organizationId = organizationId;
  }

  /**
   * Why: Reads only the active tenant's Organization row so tenant scoped services
   * cannot accidentally query another organization's settings or retention policy.
   */
  getOrganization() {
    return this.executor.organization.findUnique({
      where: { id: this.organizationId },
    });
  }

  /**
   * Why: Any raw SQL query in a tenant context must receive organizationId explicitly
   * from this wrapper so unguarded cross tenant raw queries are caught in review.
   */
  queryRaw<T = unknown>(buildSql: (organizationId: string) => Prisma.Sql): Promise<T> {
    return this.executor.$queryRaw<T>(buildSql(this.organizationId));
  }

  get memberships() {
    const organizationId = this.organizationId;
    const delegate = this.executor.membership;
    return {
      findMany: (
        args?: Omit<Prisma.MembershipFindManyArgs, 'where'> & {
          where?: Prisma.MembershipWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findFirst: (
        args?: Omit<Prisma.MembershipFindFirstArgs, 'where'> & {
          where?: Prisma.MembershipWhereInput;
        },
      ) => delegate.findFirst({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'membershipId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      findByUserId: (userId: string) => {
        assertValidUuid(userId, 'userId');
        return delegate.findUnique({
          where: { organizationId_userId: { organizationId, userId } },
        });
      },
      create: (data: Omit<Prisma.MembershipUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateById: (
        id: string,
        data: Omit<Prisma.MembershipUncheckedUpdateInput, 'organizationId'>,
      ) => {
        assertValidUuid(id, 'membershipId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: sanitizeTenantUpdateData(data),
          }),
        );
      },
      count: (where?: Prisma.MembershipWhereInput) =>
        delegate.count({ where: { ...where, organizationId } }),
    };
  }

  get organizationInvites() {
    const organizationId = this.organizationId;
    const delegate = this.executor.organizationInvite;
    return {
      findMany: (
        args?: Omit<Prisma.OrganizationInviteFindManyArgs, 'where'> & {
          where?: Prisma.OrganizationInviteWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'inviteId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      create: (data: Omit<Prisma.OrganizationInviteUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateById: (
        id: string,
        data: Omit<Prisma.OrganizationInviteUncheckedUpdateInput, 'organizationId'>,
      ) => {
        assertValidUuid(id, 'inviteId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: sanitizeTenantUpdateData(data),
          }),
        );
      },
    };
  }

  get refreshTokens() {
    const organizationId = this.organizationId;
    const delegate = this.executor.refreshToken;
    return {
      findMany: (
        args?: Omit<Prisma.RefreshTokenFindManyArgs, 'where'> & {
          where?: Prisma.RefreshTokenWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'refreshTokenId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      create: (data: Omit<Prisma.RefreshTokenUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateById: (
        id: string,
        data: Omit<Prisma.RefreshTokenUncheckedUpdateInput, 'organizationId'>,
      ) => {
        assertValidUuid(id, 'refreshTokenId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: sanitizeTenantUpdateData(data),
          }),
        );
      },
      updateMany: (args: {
        where?: Prisma.RefreshTokenWhereInput;
        data: Omit<Prisma.RefreshTokenUncheckedUpdateManyInput, 'organizationId'>;
      }) =>
        runWithPrismaErrorMapping(() =>
          delegate.updateMany({
            where: { ...args.where, organizationId },
            data: sanitizeTenantUpdateData(args.data),
          }),
        ),
    };
  }

  get vehicles() {
    const organizationId = this.organizationId;
    const delegate = this.executor.vehicle;
    return {
      findMany: (
        args?: Omit<Prisma.VehicleFindManyArgs, 'where'> & { where?: Prisma.VehicleWhereInput },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'vehicleId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      create: (data: Omit<Prisma.VehicleUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateById: (
        id: string,
        data: Omit<Prisma.VehicleUncheckedUpdateInput, 'organizationId'>,
      ) => {
        assertValidUuid(id, 'vehicleId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: sanitizeTenantUpdateData(data),
          }),
        );
      },
    };
  }

  get driverProfiles() {
    const organizationId = this.organizationId;
    const delegate = this.executor.driverProfile;
    return {
      findMany: (
        args?: Omit<Prisma.DriverProfileFindManyArgs, 'where'> & {
          where?: Prisma.DriverProfileWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'driverProfileId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      findByUserId: (userId: string) => {
        assertValidUuid(userId, 'userId');
        return delegate.findUnique({
          where: { organizationId_userId: { organizationId, userId } },
        });
      },
      create: (data: Omit<Prisma.DriverProfileUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateById: (
        id: string,
        data: Omit<Prisma.DriverProfileUncheckedUpdateInput, 'organizationId'>,
      ) => {
        assertValidUuid(id, 'driverProfileId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: sanitizeTenantUpdateData(data),
          }),
        );
      },
      updateMany: (args: {
        where?: Prisma.DriverProfileWhereInput;
        data: Omit<Prisma.DriverProfileUncheckedUpdateManyInput, 'organizationId'>;
      }) =>
        runWithPrismaErrorMapping(() =>
          delegate.updateMany({
            where: { ...args.where, organizationId },
            data: sanitizeTenantUpdateData(args.data),
          }),
        ),
    };
  }

  get deliveries() {
    const organizationId = this.organizationId;
    const delegate = this.executor.delivery;
    return {
      findMany: (
        args?: Omit<Prisma.DeliveryFindManyArgs, 'where'> & { where?: Prisma.DeliveryWhereInput },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findFirst: (
        args?: Omit<Prisma.DeliveryFindFirstArgs, 'where'> & { where?: Prisma.DeliveryWhereInput },
      ) => delegate.findFirst({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'deliveryId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      findByReferenceCode: (referenceCode: string) =>
        delegate.findUnique({
          where: { organizationId_referenceCode: { organizationId, referenceCode } },
        }),
      create: (data: Omit<Prisma.DeliveryUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateManyAndReturn: (args: {
        where?: Prisma.DeliveryWhereInput;
        data: Omit<Prisma.DeliveryUncheckedUpdateManyInput, 'organizationId'>;
      }) =>
        runWithPrismaErrorMapping(() =>
          delegate.updateManyAndReturn({
            where: { ...args.where, organizationId },
            data: sanitizeTenantUpdateData(args.data),
          }),
        ),
      count: (where?: Prisma.DeliveryWhereInput) =>
        delegate.count({ where: { ...where, organizationId } }),
    };
  }

  get deliveryStops() {
    const organizationId = this.organizationId;
    const delegate = this.executor.deliveryStop;
    return {
      findMany: (
        args?: Omit<Prisma.DeliveryStopFindManyArgs, 'where'> & {
          where?: Prisma.DeliveryStopWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'deliveryStopId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      create: (data: Omit<Prisma.DeliveryStopUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateById: (
        id: string,
        data: Omit<Prisma.DeliveryStopUncheckedUpdateInput, 'organizationId'>,
      ) => {
        assertValidUuid(id, 'deliveryStopId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: sanitizeTenantUpdateData(data),
          }),
        );
      },
    };
  }

  get deliveryEvents() {
    const organizationId = this.organizationId;
    const delegate = this.executor.deliveryEvent;
    return {
      findMany: (
        args?: Omit<Prisma.DeliveryEventFindManyArgs, 'where'> & {
          where?: Prisma.DeliveryEventWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'deliveryEventId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      findByIdempotencyKey: (actorKey: string, idempotencyKey: string) => {
        assertValidUuid(idempotencyKey, 'idempotencyKey');
        return delegate.findUnique({
          where: {
            organizationId_actorKey_idempotencyKey: {
              organizationId,
              actorKey,
              idempotencyKey,
            },
          },
        });
      },
      create: (data: Omit<Prisma.DeliveryEventUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
    };
  }

  get driverLocations() {
    const organizationId = this.organizationId;
    const delegate = this.executor.driverLocation;
    return {
      findMany: (
        args?: Omit<Prisma.DriverLocationFindManyArgs, 'where'> & {
          where?: Prisma.DriverLocationWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      create: (data: Omit<Prisma.DriverLocationUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      deleteMany: (where?: Prisma.DriverLocationWhereInput) =>
        runWithPrismaErrorMapping(() =>
          delegate.deleteMany({ where: { ...where, organizationId } }),
        ),
    };
  }

  get proofsOfDelivery() {
    const organizationId = this.organizationId;
    const delegate = this.executor.proofOfDelivery;
    return {
      findMany: (
        args?: Omit<Prisma.ProofOfDeliveryFindManyArgs, 'where'> & {
          where?: Prisma.ProofOfDeliveryWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      findById: (id: string) => {
        assertValidUuid(id, 'proofId');
        return delegate.findUnique({ where: { organizationId_id: { organizationId, id } } });
      },
      create: (data: Omit<Prisma.ProofOfDeliveryUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
    };
  }

  get realtimeOutbox() {
    const organizationId = this.organizationId;
    const delegate = this.executor.realtimeOutbox;
    return {
      findMany: (
        args?: Omit<Prisma.RealtimeOutboxFindManyArgs, 'where'> & {
          where?: Prisma.RealtimeOutboxWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      create: (data: Omit<Prisma.RealtimeOutboxUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      markPublished: (id: string, publishedAt = new Date()) => {
        assertValidUuid(id, 'outboxId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: { publishedAt },
          }),
        );
      },
    };
  }

  get devicePushTokens() {
    const organizationId = this.organizationId;
    const delegate = this.executor.devicePushToken;
    return {
      findMany: (
        args?: Omit<Prisma.DevicePushTokenFindManyArgs, 'where'> & {
          where?: Prisma.DevicePushTokenWhereInput;
        },
      ) => delegate.findMany({ ...args, where: { ...args?.where, organizationId } }),
      create: (data: Omit<Prisma.DevicePushTokenUncheckedCreateInput, 'organizationId'>) =>
        runWithPrismaErrorMapping(() => delegate.create({ data: { ...data, organizationId } })),
      updateById: (
        id: string,
        data: Omit<Prisma.DevicePushTokenUncheckedUpdateInput, 'organizationId'>,
      ) => {
        assertValidUuid(id, 'devicePushTokenId');
        return runWithPrismaErrorMapping(() =>
          delegate.update({
            where: { organizationId_id: { organizationId, id } },
            data: sanitizeTenantUpdateData(data),
          }),
        );
      },
    };
  }
}
