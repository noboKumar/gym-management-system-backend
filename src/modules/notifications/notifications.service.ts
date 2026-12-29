import crypto from "node:crypto";
import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { db, pgPool } from "../../config/database.js";

export async function listMyNotifications(
  tenantId: string,
  userId: string,
  role?: string
) {
  const rows = await db.orm.public.Notification.where({ tenantId, userId }).all();
  const items = rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const unreadCount = items.filter((item) => !item.isRead).length;
  const unreadMemberRequestCount = items.filter(
    (item) =>
      !item.isRead &&
      item.type === "NEW_MEMBER_REQUEST" &&
      item.resolvedAt === null
  ).length;

  let pendingRequestsCount = 0;
  if (role === "ADMIN" || role === "SUPER_ADMIN") {
    const res = await pgPool.query<{ pending_count: string }>(
      `SELECT COUNT(*)::text AS pending_count
       FROM "public"."join_requests"
       WHERE "tenantId" = $1 AND "status" = 'PENDING'`,
      [tenantId]
    );
    pendingRequestsCount = Number(res.rows[0]?.pending_count ?? 0);
  }

  return {
    items,
    meta: {
      unreadCount,
      unreadMemberRequestCount,
      pendingRequestsCount,
    },
  };
}

export async function markAsRead(tenantId: string, userId: string, notificationId: string) {
  const row = await db.orm.public.Notification.where({
    id: notificationId,
    tenantId,
    userId,
  }).first();
  if (!row) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Notification not found");
  }
  const now = new Date();
  return db.orm.public.Notification.where({ id: row.id }).updateFirst({
    isRead: true,
    readAt: row.readAt ?? now,
  });
}

export async function markMemberRequestNotificationsAsRead(
  tenantId: string,
  userId: string
): Promise<{ updatedCount: number }> {
  const now = new Date();
  const result = await pgPool.query(
    `UPDATE "public"."notifications"
     SET "isRead" = true,
         "readAt" = COALESCE("readAt", $3)
     WHERE "tenantId" = $1
       AND "userId" = $2
       AND "type" = 'NEW_MEMBER_REQUEST'
       AND "isRead" = false`,
    [tenantId, userId, now]
  );
  return { updatedCount: result.rowCount ?? 0 };
}

export async function notifyAdminsOfNewMemberRequest(
  tenantId: string,
  application: { id: string; fullName: string }
): Promise<void> {
  const adminsRes = await pgPool.query<{ id: string }>(
    `SELECT "id"
     FROM "public"."users"
     WHERE "tenantId" = $1
       AND "deletedAt" IS NULL
       AND "status" = 'ACTIVE'
       AND "role" IN ('ADMIN', 'SUPER_ADMIN')`,
    [tenantId]
  );

  if (adminsRes.rows.length === 0) {
    return;
  }

  const now = new Date();
  const title = "New Member Request";
  const body = `${application.fullName} has submitted a membership application and is waiting for approval.`;

  for (const admin of adminsRes.rows) {
    await pgPool.query(
      `INSERT INTO "public"."notifications" (
         "id", "tenantId", "userId", "type", "title", "body", "entityType", "entityId", "isRead", "createdAt"
       )
       SELECT $1, $2, $3, 'NEW_MEMBER_REQUEST', $4, $5, 'JoinRequest', $6, false, $7
       WHERE NOT EXISTS (
         SELECT 1 FROM "public"."notifications"
         WHERE "tenantId" = $2
           AND "userId" = $3
           AND "type" = 'NEW_MEMBER_REQUEST'
           AND "entityType" = 'JoinRequest'
           AND "entityId" = $6
       )`,
      [
        crypto.randomUUID(),
        tenantId,
        admin.id,
        title,
        body,
        application.id,
        now,
      ]
    );
  }
}

export async function resolveMemberRequestNotificationsIfNonePending(
  tenantId: string
): Promise<void> {
  const pendingRes = await pgPool.query<{ pending_count: string }>(
    `SELECT COUNT(*)::text AS pending_count
     FROM "public"."join_requests"
     WHERE "tenantId" = $1 AND "status" = 'PENDING'`,
    [tenantId]
  );

  const pendingCount = Number(pendingRes.rows[0]?.pending_count ?? 0);
  if (pendingCount > 0) {
    return;
  }

  const now = new Date();
  await pgPool.query(
    `UPDATE "public"."notifications"
     SET "resolvedAt" = COALESCE("resolvedAt", $2),
         "isRead" = true,
         "readAt" = COALESCE("readAt", $2)
     WHERE "tenantId" = $1
       AND "type" = 'NEW_MEMBER_REQUEST'
       AND "resolvedAt" IS NULL`,
    [tenantId, now]
  );
}
