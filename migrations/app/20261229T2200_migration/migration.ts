#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/92c975d493901882f2d03fe68d64b8fc0952bb07f5e1c6bba19b22a844e4e086/contract';
import endContract from '../../snapshots/92c975d493901882f2d03fe68d64b8fc0952bb07f5e1c6bba19b22a844e4e086/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/add1488997b3a9bd68baaf8c8c2d0f210f3b348d86e938bac31d9f3ac3619595/contract';
import startContract from '../../snapshots/add1488997b3a9bd68baaf8c8c2d0f210f3b348d86e938bac31d9f3ac3619595/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'gym_settings',
        column: col('minCheckoutCooldownMinutes', 'int4', {
          notNull: true,
          default: lit(10),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
