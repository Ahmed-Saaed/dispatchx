import { ConflictException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import {
  Delivery,
  DeliveryEvent,
  DriverActiveStatus,
  DriverLocation,
  DriverProfile,
  LocationSource,
  Prisma,
} from '@prisma/client';
import { PrismaService } from './prisma.service';
import { TenantPrismaClient, assertValidUuid } from './tenant-prisma.client';

const MAX_CLOCK_SKEW_AHEAD_MS = 5 * 60 * 1000;

export interface ApplyVersionedDeliveryUpdateParams {
  deliveryId: string;
  expectedVersion?: number;
  data: Omit<
    Prisma.DeliveryUncheckedUpdateManyInput,
    'id' | 'organizationId' | 'version' | 'createdAt' | 'updatedAt'
  >;
}

/**
 * Why: Every delivery state change increments Delivery.version atomically using
 * updateManyAndReturn so concurrent dispatcher or driver updates cannot silently
 * overwrite each other. A 0 row match explicitly distinguishes missing/cross tenant
 * deliveries (404) from stale version conflicts (409 with currentVersion).
 */
export async function applyVersionedDeliveryUpdate(
  tenantTx: TenantPrismaClient,
  params: ApplyVersionedDeliveryUpdateParams,
): Promise<Delivery> {
  assertValidUuid(params.deliveryId, 'deliveryId');

  const where: Prisma.DeliveryWhereInput = {
    id: params.deliveryId,
    ...(params.expectedVersion !== undefined ? { version: params.expectedVersion } : {}),
  };

  const updated = await tenantTx.deliveries.updateManyAndReturn({
    where,
    data: {
      ...params.data,
      version: { increment: 1 },
    },
  });

  if (updated.length === 1) {
    return updated[0]!;
  }

  const existing = await tenantTx.deliveries.findById(params.deliveryId);
  if (!existing) {
    throw new NotFoundException('Delivery not found.');
  }

  throw new ConflictException({
    message: 'Delivery has been updated by another actor. Refresh and retry.',
    currentVersion: existing.version,
  });
}

export interface RecordIdempotentDeliveryCommandParams {
  deliveryId: string;
  actorUserId: string | null;
  idempotencyKey: string;
  eventType: string;
}

export interface IdempotentDeliveryCommandResult {
  delivery: Delivery;
  event: DeliveryEvent;
  replayed: boolean;
}

function extractPrismaKnownError(error: unknown): Prisma.PrismaClientKnownRequestError | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'cause' in error &&
    (error as { cause: unknown }).cause instanceof Prisma.PrismaClientKnownRequestError
  ) {
    return (error as { cause: Prisma.PrismaClientKnownRequestError }).cause;
  }
  return null;
}

function isIdempotencyUniqueViolation(error: Prisma.PrismaClientKnownRequestError): boolean {
  if (error.code !== 'P2002') {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.includes('idempotency_key') || target.includes('idempotencyKey');
  }
  if (typeof target === 'string') {
    return target.includes('idempotency_key') || target.includes('idempotencyKey');
  }
  return false;
}

async function resolveExistingIdempotentCommand(
  tenant: TenantPrismaClient,
  actorKey: string,
  params: RecordIdempotentDeliveryCommandParams,
): Promise<IdempotentDeliveryCommandResult | null> {
  const existingEvent = await tenant.deliveryEvents.findByIdempotencyKey(
    actorKey,
    params.idempotencyKey,
  );
  if (!existingEvent) {
    return null;
  }

  // Why: Reusing an idempotency key for a different delivery or command type indicates
  // a buggy client or replay attack and must fail loudly with 409 Conflict.
  if (
    existingEvent.deliveryId !== params.deliveryId ||
    existingEvent.eventType !== params.eventType
  ) {
    throw new ConflictException({
      message: 'Idempotency key was already used for a different delivery command.',
      existingDeliveryId: existingEvent.deliveryId,
      existingEventType: existingEvent.eventType,
    });
  }

  const existingDelivery = await tenant.deliveries.findById(existingEvent.deliveryId);
  if (!existingDelivery) {
    throw new NotFoundException('Delivery not found.');
  }

  return {
    delivery: existingDelivery,
    event: existingEvent,
    replayed: true,
  };
}

/**
 * Why: Retried driver or dispatcher commands must apply at most once even when paired
 * with expectedVersion or state transition guards inside `work`. We pre check for an
 * existing DeliveryEvent before starting a transaction (so sequential retries replay
 * immediately without tripping a stale expectedVersion 409), and also handle concurrent
 * races outside `$transaction` after rollback (avoiding PostgreSQL 25P02 aborted state).
 */
export async function recordIdempotentDeliveryCommand(
  prismaService: PrismaService,
  organizationId: string,
  params: RecordIdempotentDeliveryCommandParams,
  work: (
    tenantTx: TenantPrismaClient,
    actorKey: string,
  ) => Promise<{ delivery: Delivery; event: DeliveryEvent }>,
): Promise<IdempotentDeliveryCommandResult> {
  assertValidUuid(organizationId, 'organizationId');
  assertValidUuid(params.deliveryId, 'deliveryId');
  assertValidUuid(params.idempotencyKey, 'idempotencyKey');
  if (params.actorUserId !== null) {
    assertValidUuid(params.actorUserId, 'actorUserId');
  }

  // Why: Non null actorKey ('system' or actorUserId) matches the native Prisma unique
  // index @@unique([organizationId, actorKey, idempotencyKey]).
  const actorKey = params.actorUserId ?? 'system';
  const tenant = prismaService.forOrganization(organizationId);

  const preExisting = await resolveExistingIdempotentCommand(tenant, actorKey, params);
  if (preExisting) {
    return preExisting;
  }

  try {
    const { delivery, event } = await prismaService.runTenantTransaction(
      organizationId,
      async (tenantTx) => {
        const result = await work(tenantTx, actorKey);
        // Why: Verify work persisted the exact idempotency contract before committing so
        // a buggy caller cannot silently disable replay protection.
        if (
          result.event.idempotencyKey !== params.idempotencyKey ||
          result.event.deliveryId !== params.deliveryId ||
          result.event.eventType !== params.eventType ||
          result.event.actorKey !== actorKey
        ) {
          throw new InternalServerErrorException(
            'Delivery command persisted mismatched idempotency event metadata.',
          );
        }
        return result;
      },
    );
    return { delivery, event, replayed: false };
  } catch (error: unknown) {
    const prismaError = extractPrismaKnownError(error);
    const isIdempotencyRace =
      (prismaError !== null && isIdempotencyUniqueViolation(prismaError)) ||
      (prismaError === null && error instanceof ConflictException);

    if (!isIdempotencyRace) {
      throw error;
    }

    const replayed = await resolveExistingIdempotentCommand(tenant, actorKey, params);
    if (!replayed) {
      throw error;
    }

    return replayed;
  }
}

export interface RecordDriverLocationSample {
  driverProfileId: string;
  lat: number;
  lng: number;
  accuracyM: number;
  heading?: number | null;
  speed?: number | null;
  capturedAtDevice: Date;
  isSimulated: boolean;
  source: LocationSource;
}

/**
 * Why: Every valid GPS sample is appended to DriverLocation history, while the live
 * DriverProfile.last* snapshot updates atomically only when the driver is currently
 * 'on_shift', the sample is at least as recent as the current snapshot, and it is not
 * more than 5 minutes ahead of server time (preventing off shift privacy leaks, out of
 * order uploads, or skewed device clocks from poisoning the live map).
 */
export async function recordDriverLocation(
  tenantTx: TenantPrismaClient,
  sample: RecordDriverLocationSample,
): Promise<{ location: DriverLocation; snapshotUpdated: boolean }> {
  assertValidUuid(sample.driverProfileId, 'driverProfileId');

  const location = await tenantTx.driverLocations.create({
    driverProfileId: sample.driverProfileId,
    lat: sample.lat,
    lng: sample.lng,
    accuracyM: sample.accuracyM,
    heading: sample.heading ?? null,
    speed: sample.speed ?? null,
    capturedAtDevice: sample.capturedAtDevice,
    isSimulated: sample.isSimulated,
    source: sample.source,
  });

  const maxAllowedDeviceTimeMs = location.receivedAtServer.getTime() + MAX_CLOCK_SKEW_AHEAD_MS;
  let snapshotUpdated = false;

  if (sample.capturedAtDevice.getTime() <= maxAllowedDeviceTimeMs) {
    const updateResult = await tenantTx.driverProfiles.updateMany({
      where: {
        id: sample.driverProfileId,
        activeStatus: DriverActiveStatus.on_shift,
        OR: [
          { lastLocationCapturedAt: null },
          { lastLocationCapturedAt: { lte: sample.capturedAtDevice } },
        ],
      },
      data: {
        lastLat: sample.lat,
        lastLng: sample.lng,
        lastAccuracyM: sample.accuracyM,
        lastLocationCapturedAt: sample.capturedAtDevice,
        lastLocationReceivedAt: location.receivedAtServer,
        lastLocationIsSimulated: sample.isSimulated,
      },
    });
    snapshotUpdated = updateResult.count === 1;
  }

  return { location, snapshotUpdated };
}

export interface SetDriverShiftStatusParams {
  driverProfileId: string;
  activeStatus: DriverActiveStatus;
}

/**
 * Why: Location privacy requires clearing the live DriverProfile coordinate snapshot
 * whenever a driver leaves 'on_shift' (offline, available, or inactive) so off shift
 * drivers never linger as active pins on the dispatcher map.
 */
export async function setDriverShiftStatus(
  tenantTx: TenantPrismaClient,
  params: SetDriverShiftStatusParams,
): Promise<DriverProfile> {
  assertValidUuid(params.driverProfileId, 'driverProfileId');

  const clearSnapshot = params.activeStatus !== 'on_shift';

  return tenantTx.driverProfiles.updateById(params.driverProfileId, {
    activeStatus: params.activeStatus,
    ...(clearSnapshot
      ? {
          lastLat: null,
          lastLng: null,
          lastAccuracyM: null,
          lastLocationCapturedAt: null,
          lastLocationReceivedAt: null,
          lastLocationIsSimulated: false,
        }
      : {}),
  });
}
