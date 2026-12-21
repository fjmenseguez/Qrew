#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2f941f85ec61503b8afa61c8110cd541da0209935d025c483bb6e2608e6b613f/contract.js';
import startContract from '../../snapshots/2f941f85ec61503b8afa61c8110cd541da0209935d025c483bb6e2608e6b613f/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bc44288fa486b82add0a3d162032f4876ac63a445d89b66d88820c98c7d10516/contract.js';
import endContract from '../../snapshots/bc44288fa486b82add0a3d162032f4876ac63a445d89b66d88820c98c7d10516/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'error_logs',
        columns: [
          col('actor_user_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('message', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('organization_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('payload', 'jsonb', {
            notNull: true,
            default: lit({}),
            codecRef: { codecId: 'pg/jsonb@1' },
          }),
          col('request_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('section', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'error_logs',
        index: 'error_logs_organization_id_created_at_idx',
        columns: ['organization_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'error_logs',
        index: 'error_logs_organization_id_section_idx',
        columns: ['organization_id', 'section'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'error_logs',
        foreignKey: {
          name: 'error_logs_organization_id_fkey',
          columns: ['organization_id'],
          references: { schema: 'public', table: 'organizations', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
