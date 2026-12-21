#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/74eca25dc976eb32f9443a29f2673c364a8cf85d9879e0d5a92b7e457ff874a0/contract.js';
import endContract from '../../snapshots/74eca25dc976eb32f9443a29f2673c364a8cf85d9879e0d5a92b7e457ff874a0/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bc44288fa486b82add0a3d162032f4876ac63a445d89b66d88820c98c7d10516/contract.js';
import startContract from '../../snapshots/bc44288fa486b82add0a3d162032f4876ac63a445d89b66d88820c98c7d10516/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [];
  }
}

MigrationCLI.run(import.meta.url, M);
