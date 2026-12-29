#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/70ca5446f15c0e6760788a869deadbceddcd3de5f49541b2e3625e1978d99464/contract';
import startContract from '../../snapshots/70ca5446f15c0e6760788a869deadbceddcd3de5f49541b2e3625e1978d99464/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/edd0d3921b5c6357f012df88bf1f538d1fc35eaa71b27ff165060bc8fc687244/contract';
import endContract from '../../snapshots/edd0d3921b5c6357f012df88bf1f538d1fc35eaa71b27ff165060bc8fc687244/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'notifications',
        column: col('entityId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'notifications',
        column: col('entityType', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'notifications',
        column: col('resolvedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_tenantId_type_resolvedAt_idx_ba081f43',
        columns: ['tenantId', 'type', 'resolvedAt'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
