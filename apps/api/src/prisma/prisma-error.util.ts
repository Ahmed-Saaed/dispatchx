import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Why: Translates Prisma known request errors into clean NestJS HTTP exceptions without
 * leaking internal database constraint names or column identifiers to API clients.
 * The original Prisma error is preserved on `cause` so internal helpers (such as
 * recordIdempotentDeliveryCommand) can inspect P2002 metadata safely.
 */
export function mapPrismaError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw new ConflictException('A conflicting record already exists.', { cause: error });
    }
    if (error.code === 'P2003') {
      throw new BadRequestException('Referenced record does not exist within this organization.', {
        cause: error,
      });
    }
    if (error.code === 'P2025') {
      throw new NotFoundException('Requested record was not found.', { cause: error });
    }
  }
  throw error;
}

/**
 * Why: Applies consistent Prisma error translation across both transactional and
 * non transactional tenant writes so missing/cross tenant updateById (P2025),
 * duplicate keys (P2002), and FK violations (P2003) never escape as HTTP 500.
 */
export async function runWithPrismaErrorMapping<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error: unknown) {
    mapPrismaError(error);
  }
}
