import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { definePrismaConfig } from 'prisma/config';
import {
  defineConfig,
  postgres16,
  postgresDriver,
  prisma7Schema,
} from '@prisma/orm-postgres/config';

const apiRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(apiRoot, '../..');
for (const file of [resolve(repoRoot, '.env'), resolve(apiRoot, '.env')]) {
  if (existsSync(file)) {
    loadDotenv({ path: file, override: false });
    break;
  }
}

export default definePrismaConfig({
  orm: defineConfig({
    contract: prisma7Schema('prisma/schema.prisma', {
      requiredCapabilities: [...postgres16, ...postgresDriver],
    }),
    output: '../../packages/database/src/prisma',
    db: {
      connection: process.env['DATABASE_URL'],
    },
  }),
});
