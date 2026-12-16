import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { loadEnv } from '@qrew/config';

const apiIndexDir = dirname(fileURLToPath(import.meta.url));

function resolveApiDistRoot(): string {
  const candidates = [
    join(process.cwd(), 'apps/api/dist'),
    join(apiIndexDir, '../apps/api/dist'),
  ];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'app.module.js'))) {
      return candidate;
    }
  }
  throw new Error(
    `Compiled API not found (expected apps/api/dist/app.module.js). cwd=${process.cwd()}`,
  );
}

async function importFromApiDist<T>(relativePath: string): Promise<T> {
  const distRoot = resolveApiDistRoot();
  const href = pathToFileURL(join(distRoot, relativePath)).href;
  return import(href) as Promise<T>;
}

let cachedServer: express.Express | null = null;
let bootstrapError: Error | null = null;

async function getServer(): Promise<express.Express> {
  if (cachedServer) {
    return cachedServer;
  }
  if (bootstrapError) {
    throw bootstrapError;
  }
  try {
    const env = loadEnv();
    const { AppModule } = await importFromApiDist<{ AppModule: new () => unknown }>('app.module.js');
    const { HttpExceptionFilter } = await importFromApiDist<{ HttpExceptionFilter: new () => unknown }>(
      'common/http-exception.filter.js',
    );

    const server = express();
    const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
      cors: { origin: env.WEB_ORIGIN, credentials: true },
    });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    cachedServer = server;
    return server;
  } catch (error) {
    bootstrapError = error instanceof Error ? error : new Error(String(error));
    console.error('[api] bootstrap failed', bootstrapError);
    throw bootstrapError;
  }
}

export default async function handler(req: express.Request, res: express.Response) {
  try {
    const server = await getServer();
    return server(req, res);
  } catch (error) {
    console.error('[api] request failed before Nest handled it', error);
    if (!res.headersSent) {
      res.status(500).json({
        error: {
          code: 'FUNCTION_BOOTSTRAP_FAILED',
          message: 'API failed to start. Check Vercel function logs (Prisma engine, DATABASE_URL, WEB_ORIGIN).',
        },
      });
    }
  }
}