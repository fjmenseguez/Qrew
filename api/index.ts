import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import express from 'express';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { loadEnv } from '@qrew/config';
import { AppModule } from '../apps/api/dist/app.module.js';
import { HttpExceptionFilter } from '../apps/api/dist/common/http-exception.filter.js';

let cachedServer: express.Express | null = null;

async function getServer(): Promise<express.Express> {
  if (cachedServer) {
    return cachedServer;
  }
  const env = loadEnv();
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
}

export default async function handler(req: express.Request, res: express.Response) {
  const server = await getServer();
  return server(req, res);
}
