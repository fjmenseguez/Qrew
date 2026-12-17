import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import { loadEnv } from '@qrew/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { SESSION_COOKIE } from '@qrew/types';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { runMigrations, shouldMigrateOnBoot } from './infrastructure/run-migrations.js';

async function bootstrap() {
  const env = loadEnv();
  if (shouldMigrateOnBoot()) {
    await runMigrations();
  }
  const app = await NestFactory.create(AppModule, {
    cors: { origin: env.WEB_ORIGIN, credentials: true },
  });

  app.use(cookieParser());
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new HttpExceptionFilter());

  const swagger = new DocumentBuilder()
    .setTitle('Qrew API')
    .setDescription(
      [
        'Workforce platform REST API.',
        '',
        'Web app authentication uses the `qrew_session` cookie after login.',
        'External apps can send `Authorization: Bearer <api-key>` or `X-Api-Key`.',
        'Create keys in Settings (shown once). Never log or commit secrets.',
      ].join('\n'),
    )
    .setVersion(env.APP_VERSION)
    .addCookieAuth(SESSION_COOKIE, { type: 'apiKey', in: 'cookie', name: SESSION_COOKIE }, 'cookie')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'API Key', description: 'Organization API key' }, 'bearer')
    .addApiKey({ type: 'apiKey', name: 'X-Api-Key', in: 'header' }, 'apiKey')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swagger), {
    useGlobalPrefix: false,
    swaggerOptions: { persistAuthorization: true, withCredentials: true },
  });

  await app.listen(env.API_PORT);
}

void bootstrap();
