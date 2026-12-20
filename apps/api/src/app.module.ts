import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ZodValidationPipe } from 'nestjs-zod';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { RequestIdMiddleware } from './common/request-id.middleware';
import { HealthController } from './health/health.controller';
import { PrismaService } from './prisma/prisma.service';

/**
 * Why: Root modular monolith composition. Domain modules (identity, deliveries, assignment,
 * location, realtime, proof) will register here slice by slice as they are designed.
 */
@Module({
  controllers: [HealthController],
  providers: [
    PrismaService,
    {
      // Why: Enforces Zod contract validation globally on every incoming DTO.
      provide: APP_PIPE,
      useClass: ZodValidationPipe,
    },
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Why: Express 5 (path-to-regexp v8) requires named wildcard syntax '{*path}' instead of '*'.
    consumer.apply(RequestIdMiddleware).forRoutes('{*path}');
  }
}
