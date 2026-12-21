#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/74eca25dc976eb32f9443a29f2673c364a8cf85d9879e0d5a92b7e457ff874a0/contract.js';
import startContract from '../../snapshots/74eca25dc976eb32f9443a29f2673c364a8cf85d9879e0d5a92b7e457ff874a0/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a3bcdc6f3518acd5a8caba78c9a66a49ea6fc39fe957b353cf61bc192930868c/contract.js';
import endContract from '../../snapshots/a3bcdc6f3518acd5a8caba78c9a66a49ea6fc39fe957b353cf61bc192930868c/contract.json' with { type: 'json' };
import { col, Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'talent_profiles',
        column: col('personal_email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'talent_profiles',
        index: 'talent_profiles_organization_id_personal_email_idx',
        columns: ['organization_id', 'personal_email'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
