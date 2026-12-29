#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/70ca5446f15c0e6760788a869deadbceddcd3de5f49541b2e3625e1978d99464/contract';
import endContract from '../../snapshots/70ca5446f15c0e6760788a869deadbceddcd3de5f49541b2e3625e1978d99464/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e626da48c8bbc0ee75ee15e61cf8e9247fe8c8bc919c91f82568dbd66d9fa15b/contract';
import startContract from '../../snapshots/e626da48c8bbc0ee75ee15e61cf8e9247fe8c8bc919c91f82568dbd66d9fa15b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'members',
        column: col('welcomeAcknowledgedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
