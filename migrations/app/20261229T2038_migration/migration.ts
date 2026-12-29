#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/add1488997b3a9bd68baaf8c8c2d0f210f3b348d86e938bac31d9f3ac3619595/contract';
import endContract from '../../snapshots/add1488997b3a9bd68baaf8c8c2d0f210f3b348d86e938bac31d9f3ac3619595/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/edd0d3921b5c6357f012df88bf1f538d1fc35eaa71b27ff165060bc8fc687244/contract';
import startContract from '../../snapshots/edd0d3921b5c6357f012df88bf1f538d1fc35eaa71b27ff165060bc8fc687244/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'gym_settings',
        column: col('autoFreezeGraceDays', 'int4', {
          notNull: true,
          default: lit(30),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'memberships',
        column: col('autoFrozenAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'memberships',
        column: col('freezeReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'memberships',
        column: col('frozenById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'memberships',
        column: col('unfrozenAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'memberships',
        column: col('unfrozenById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'payments',
        column: col('idempotencyKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'payments',
        constraint: 'payments_tenantId_idempotencyKey_key',
        columns: ['tenantId', 'idempotencyKey'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
