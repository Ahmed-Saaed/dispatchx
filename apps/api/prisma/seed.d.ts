import { PrismaClient } from '@prisma/client';
export declare function seedNorthstarCourier(prisma: PrismaClient): Promise<{
  organizationId: string;
  deliveriesCount: number;
}>;
