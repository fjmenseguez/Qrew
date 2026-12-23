import 'reflect-metadata';
import dns from 'node:dns';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { loadEnv } from '@qrew/config';

dns.setDefaultResultOrder('ipv4first');

const handlerDir = dirname(fileURLToPath(import.meta.url));

function bundleRootDir(): string {
  if (existsSync(join(handlerDir, 'api-dist'))) {
    return handlerDir;
  }
  if (existsSync(join(handlerDir, 'app.module.js'))) {
    return handlerDir;
  }
  return join(process.cwd(), 'api', '_bundle');
}

function resolveApiDistRoot(): string {
  const bundleRoot = bundleRootDir();
  const candidates = [
    join(bundleRoot, 'api-dist'),
    bundleRoot,
    join(process.cwd(), 'api', '_bundle', 'api-dist'),
    join(process.cwd(), 'apps', 'api', 'dist'),
  ];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'app.module.js'))) {
      return candidate;
    }
  }
  throw new Error(
    `Compiled API not found (app.module.js). Tried: ${candidates.join(', ')}. cwd=${process.cwd()}`,
  );
}

async function importFromApiDist<T>(relativePath: string): Promise<T> {
  const distRoot = resolveApiDistRoot();
  const href = pathToFileURL(join(distRoot, relativePath)).href;
  return import(href) as Promise<T>;
}

const BOOTSTRAP_DEADLINE_MS = 45_000;

let cachedServer: express.Express | null = null;
let bootstrapError: Error | null = null;

async function withDeadline<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function getServer(): Promise<express.Express> {
  if (cachedServer) {
    return cachedServer;
  }
  if (bootstrapError) {
    throw bootstrapError;
  }
  try {
    const started = Date.now();
    const env = loadEnv();
    const { runMigrations, shouldMigrateOnBoot } = await importFromApiDist<{
      runMigrations: () => Promise<void>;
      shouldMigrateOnBoot: () => boolean;
    }>('infrastructure/run-migrations.js');
    if (shouldMigrateOnBoot()) {
      try {
        await runMigrations();
        console.info('[api] migrations applied', `${Date.now() - started}ms`);
      } catch (error) {
        console.error(
          '[api] boot migrate failed; continuing (Vercel build migrate is source of truth)',
          error instanceof Error ? error.message : error,
        );
      }
    }
    const { AppModule } = await importFromApiDist<{ AppModule: new () => unknown }>('app.module.js');
    console.info('[api] modules imported', `${Date.now() - started}ms`);

    const server = express();
    const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
      cors: { origin: env.WEB_ORIGIN, credentials: true },
      logger: ['error'],
    });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    await app.init();
    cachedServer = server;
    console.info('[api] nest ready', `${Date.now() - started}ms`);
    return server;
  } catch (error) {
    bootstrapError = error instanceof Error ? error : new Error(String(error));
    console.error('[api] bootstrap failed', bootstrapError.stack ?? bootstrapError.message);
    throw bootstrapError;
  }
}

export default async function handler(req: express.Request, res: express.Response) {
  const started = String(Date.now());
  process.env.QREW_REQUEST_STARTED_MS = started;
  process.env.QREW_INVOKE_STARTED_MS = started;
  try {
    const server = await withDeadline(
      getServer(),
      BOOTSTRAP_DEADLINE_MS,
      `API bootstrap exceeded ${BOOTSTRAP_DEADLINE_MS}ms.`,
    );
    server(req, res);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    console.error('[api] request failed before Nest handled it', message);
    if (!res.headersSent) {
      res.status(500).json({
        error: {
          code: 'FUNCTION_BOOTSTRAP_FAILED',
          message,
          stack: process.env.NODE_ENV === 'production' ? undefined : stack,
        },
      });
    }
  }
}
