import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: ".env.local" });
dotenv.config();

export async function ensureCustomIndexes(): Promise<void> {
  const connectionString = process.env["DATABASE_URL_UNPOOLED"] ?? process.env["DATABASE_URL"];
  if (!connectionString) {
    throw new Error("DATABASE_URL or DATABASE_URL_UNPOOLED is required");
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_active_attendance_per_member
      ON "public"."attendance_sessions" ("tenantId", "memberId")
      WHERE "state" = 'INSIDE_GYM';
    `);
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  ensureCustomIndexes()
    .then(() => console.log("Custom indexes verified"))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
