import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import pg from "pg";
import type { Contract } from "../../prisma/contract.d.js";
import contractJson from "../../prisma/contract.json" with { type: "json" };
import { env } from "./env.js";

export const contract = contractFromJson<Contract>(contractJson);

export const db = postgres({
  contract,
  url: env.databaseUrl,
});

export const pgPool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

export async function checkDatabaseHealth(): Promise<{ ok: boolean; latencyMs: number }> {
  const start = Date.now();
  await pgPool.query("SELECT 1");
  return {
    ok: true,
    latencyMs: Date.now() - start,
  };
}

export async function disconnectDatabase(): Promise<void> {
  await Promise.all([db.close(), pgPool.end()]);
}
