import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { getEnv } from './config/env';

async function bootstrap(): Promise<void> {
  // Why: Validate environment variables before creating the Nest application so invalid
  // config fails fast with a clear message.
  const env = getEnv();
  const app = await NestFactory.create(AppModule);

  // Why: All REST routes live under /v1 per API_REALTIME.md to allow non breaking evolution.
  app.setGlobalPrefix('v1');

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  // Why: Restrict browser CORS to explicitly configured origins rather than a wildcard.
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('DispatchX API')
    .setDescription('Logistics and fleet operations REST API')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('v1/docs', app, document);

  await app.listen(env.PORT);
}

void bootstrap();
