import 'reflect-metadata';
import dns from 'node:dns';
import { existsSync, readdirSync } from 'node:fs';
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

function wirePrismaGeneratedPath() {
  const bundleRoot = bundleRootDir();
  const roots = [
    join(bundleRoot, 'prisma-generated', 'prisma'),
    join(bundleRoot, 'prisma-generated'),
    join(process.cwd(), 'api', '_bundle', 'prisma-generated', 'prisma'),
    join(process.cwd(), 'api', '_bundle', 'prisma-generated'),
  ];
  for (const dir of roots) {
    if (!existsSync(dir)) {
      continue;
    }
    const engine = readdirSync(dir).find((name) => name.includes('query_engine') && name.endsWith('.node'));
    if (engine) {
      process.env.PRISMA_QUERY_ENGINE_LIBRARY = join(dir, engine);
      return;
    }
  }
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
    wirePrismaGeneratedPath();
    console.info('[api] prisma engine', process.env.PRISMA_QUERY_ENGINE_LIBRARY ?? 'not found');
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
    const { HttpExceptionFilter } = await importFromApiDist<{
      HttpExceptionFilter: new () => import('@nestjs/common').ExceptionFilter;
    }>('common/http-exception.filter.js');
    console.info('[api] modules imported', `${Date.now() - started}ms`);

    const server = express();
    const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
      cors: { origin: env.WEB_ORIGIN, credentials: true },
      logger: ['error'],
    });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter());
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
  process.env.QREW_INVOKE_STARTED_MS = String(Date.now());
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
