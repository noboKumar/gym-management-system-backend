import crypto from "node:crypto";
import { pgPool } from "../../config/database.js";
import { logger } from "../../config/logger.js";

export interface AutoFreezeResult {
  frozenCount: number;
  membershipIds: string[];
}

/**
 * Automatically freezes expired memberships that have exceeded the tenant's
 * configured autoFreezeGraceDays (default 30 days) without renewal.
 *
 * Rules:
 * - Idempotent: only processes memberships where autoFrozenAt IS NULL and frozenAt IS NULL.
 * - Never touches manually frozen accounts (frozenAt IS NOT NULL).
 * - Never downgrades the user's MEMBER role or deletes financial dues/history.
 */
export async function runAutoFreezeExpiredMemberships(
  scopedTenantId?: string
): Promise<AutoFreezeResult> {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    const params: unknown[] = [];
    const tenantFilter = scopedTenantId ? `AND m."tenantId" = $1` : "";
    if (scopedTenantId) {
      params.push(scopedTenantId);
    }

    const candidatesRes = await client.query<{
      membershipId: string;
      tenantId: string;
      memberId: string;
      endDate: Date;
      autoFreezeGraceDays: number;
    }>(
      `
      SELECT
        m."id" AS "membershipId",
        m."tenantId" AS "tenantId",
        m."memberId" AS "memberId",
        m."endDate" AS "endDate",
        COALESCE(gs."autoFreezeGraceDays", 30) AS "autoFreezeGraceDays"
      FROM "public"."memberships" m
      INNER JOIN "public"."members" mem ON mem."id" = m."memberId"
      LEFT JOIN "public"."gym_settings" gs ON gs."tenantId" = m."tenantId"
      WHERE mem."deletedAt" IS NULL
        AND mem."approvalStatus" = 'APPROVED'
        AND m."status" IN ('ACTIVE', 'EXPIRED')
        AND m."frozenAt" IS NULL
        AND m."autoFrozenAt" IS NULL
        AND (m."endDate" + (COALESCE(gs."autoFreezeGraceDays", 30) * INTERVAL '1 day')) <= NOW()
        AND NOT EXISTS (
          SELECT 1
          FROM "public"."memberships" newer
          WHERE newer."tenantId" = m."tenantId"
            AND newer."memberId" = m."memberId"
            AND newer."id" <> m."id"
            AND newer."status" IN ('ACTIVE', 'PENDING')
            AND newer."endDate" > m."endDate"
        )
        ${tenantFilter}
      FOR UPDATE OF m SKIP LOCKED
      `,
      params
    );

    if (candidatesRes.rows.length === 0) {
      await client.query("COMMIT");
      return { frozenCount: 0, membershipIds: [] };
    }

    const now = new Date();
    const frozenIds: string[] = [];

    for (const row of candidatesRes.rows) {
      const reason = `Automatic freeze after ${row.autoFreezeGraceDays}-day grace period without renewal`;

      await client.query(
        `
        UPDATE "public"."memberships"
        SET "status" = 'FROZEN',
            "frozenAt" = $1,
            "autoFrozenAt" = $1,
            "freezeReason" = $2,
            "updatedAt" = $1
        WHERE "id" = $3 AND "tenantId" = $4 AND "autoFrozenAt" IS NULL
        `,
        [now, reason, row.membershipId, row.tenantId]
      );

      await client.query(
        `
        UPDATE "public"."members"
        SET "status" = 'FROZEN',
            "updatedAt" = $1
        WHERE "id" = $2 AND "tenantId" = $3
        `,
        [now, row.memberId, row.tenantId]
      );

      await client.query(
        `
        INSERT INTO "public"."audit_logs" (
          "id", "tenantId", "actorId", "action", "entityType", "entityId", "metadata", "createdAt"
        ) VALUES ($1, $2, NULL, 'MEMBERSHIP_AUTO_FROZEN', 'Membership', $3, $4::jsonb, $5)
        `,
        [
          crypto.randomUUID(),
          row.tenantId,
          row.membershipId,
          JSON.stringify({
            memberId: row.memberId,
            endDate: row.endDate.toISOString(),
            graceDays: row.autoFreezeGraceDays,
            reason,
          }),
          now,
        ]
      );

      frozenIds.push(row.membershipId);
    }

    await client.query("COMMIT");
    return { frozenCount: frozenIds.length, membershipIds: frozenIds };
  } catch (err) {
    await client.query("ROLLBACK");
    logger.error({ err }, "Failed to run auto-freeze expired memberships job");
    throw err;
  } finally {
    client.release();
  }
}

let autoFreezeInterval: NodeJS.Timeout | null = null;
let autoFreezeStartupTimeout: NodeJS.Timeout | null = null;

export function startAutoFreezeScheduler(): void {
  if (autoFreezeInterval) return;

  const runSafe = () => {
    void runAutoFreezeExpiredMemberships().catch((err) => {
      logger.error({ err }, "Scheduled auto-freeze job failed");
    });
  };

  autoFreezeStartupTimeout = setTimeout(runSafe, 15_000);
  autoFreezeStartupTimeout.unref();

  autoFreezeInterval = setInterval(runSafe, 60 * 60 * 1000);
  autoFreezeInterval.unref();
}

export function stopAutoFreezeScheduler(): void {
  if (autoFreezeStartupTimeout) {
    clearTimeout(autoFreezeStartupTimeout);
    autoFreezeStartupTimeout = null;
  }
  if (autoFreezeInterval) {
    clearInterval(autoFreezeInterval);
    autoFreezeInterval = null;
  }
}
