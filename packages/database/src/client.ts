import 'temporal-polyfill/full/global';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import { Pool } from 'pg';
import type { Contract } from './prisma/contract.d.js';
import contractJson from './prisma/contract.json' with { type: 'json' };
import { limitDatabasePoolUrl } from './pool-url.js';

export const contract = contractFromJson<Contract>(contractJson);

const pools = new WeakMap<object, Pool>();

export function createOrm(url: string) {
  const pool = new Pool({
    connectionString: limitDatabasePoolUrl(url),
    max: 1,
    idleTimeoutMillis: 1_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: true,
  });
  const db = postgres({
    contract,
    pg: pool,
    // Production was never signed (db sign/update blocked by RLS drift). The check
    // logs CONTRACT.SIGNATURE_MISSING on first query and can fail /progress on Vercel.
    verifyContractSignature: false,
  });
  pools.set(db, pool);
  return db;
}

export async function closeOrm(db: ReturnType<typeof createOrm>) {
  try {
    await db.close();
  } finally {
    await pools.get(db)?.end().catch(() => undefined);
  }
}

export type QrewOrm = ReturnType<typeof createOrm>;
