import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { HealthResponse, HealthResponseSchema } from '@dispatchx/contracts';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Why: Exposes a versioned /v1/health probe so web, mobile, and CI can confirm the API
 * boots, resolves shared contracts, and reports Neon database connectivity honestly.
 */
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOkResponse({ description: 'Service and database health status' })
  async getHealth(): Promise<HealthResponse> {
    const database = await this.prisma.checkConnection();
    const payload: HealthResponse = {
      status: database === 'unreachable' ? 'degraded' : 'ok',
      service: 'dispatchx-api',
      database,
      serverTimeUtc: new Date().toISOString(),
    };
    // Why: Validate our own response against the shared contract at the boundary.
    return HealthResponseSchema.parse(payload);
  }
}
