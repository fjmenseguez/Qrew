import 'temporal-polyfill/full/global';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './prisma/contract.d.js';
import contractJson from './prisma/contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

export function createOrm(url: string) {
  return postgres({
    contract,
    url,
  });
}

export type QrewOrm = ReturnType<typeof createOrm>;
