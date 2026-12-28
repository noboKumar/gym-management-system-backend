import { Pool } from "pg";
import { env } from "./env.js";
export const pool = new Pool({
    connectionString: env.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
});
/**
 * Verifies connectivity to Lakebase Postgres on Neon using a lightweight query.
 */
export async function checkDatabaseHealth() {
    const start = Date.now();
    const result = await pool.query("SELECT NOW() AS now");
    const now = result.rows[0]?.now;
    return {
        ok: true,
        latencyMs: Date.now() - start,
        databaseTime: now instanceof Date ? now.toISOString() : String(now),
    };
}
