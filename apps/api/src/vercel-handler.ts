import 'reflect-metadata';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import serverless from 'serverless-http';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { loadEnv } from '@qrew/config';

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

type ServerlessHandler = ReturnType<typeof serverless>;

let cachedHandler: ServerlessHandler | null = null;
let bootstrapError: Error | null = null;

async function getHandler(): Promise<ServerlessHandler> {
  if (cachedHandler) {
    return cachedHandler;
  }
  if (bootstrapError) {
    throw bootstrapError;
  }
  try {
    wirePrismaGeneratedPath();
    const env = loadEnv();
    const { AppModule } = await importFromApiDist<{ AppModule: new () => unknown }>('app.module.js');
    const { HttpExceptionFilter } = await importFromApiDist<{
      HttpExceptionFilter: new () => import('@nestjs/common').ExceptionFilter;
    }>('common/http-exception.filter.js');

    const server = express();
    const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
      cors: { origin: env.WEB_ORIGIN, credentials: true },
    });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    cachedHandler = serverless(server);
    return cachedHandler;
  } catch (error) {
    bootstrapError = error instanceof Error ? error : new Error(String(error));
    console.error('[api] bootstrap failed', bootstrapError.stack ?? bootstrapError.message);
    throw bootstrapError;
  }
}

export default async function handler(req: express.Request, res: express.Response) {
  try {
    const run = await getHandler();
    return run(req, res);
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