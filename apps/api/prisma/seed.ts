import { PrismaClient } from '@prisma/client';
import { seedNorthstarCourier } from '../src/prisma/seed-northstar';

/**
 * Why: Thin CLI entrypoint executed by `prisma db seed` (`tsx prisma/seed.ts`).
 * Core seed logic lives in `src/prisma/seed-northstar.ts` so TypeScript rootDir and
 * integration tests can import it cleanly.
 */
async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const result = await seedNorthstarCourier(prisma);
    console.log(
      `Seeded Northstar Courier (org=${result.organizationId}, deliveries=${result.deliveriesCount}).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Failed to seed DispatchX database:', error);
  process.exitCode = 1;
});
