import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { db } from "../../config/database.js";

export async function listMyNotifications(tenantId: string, userId: string) {
  const rows = await db.orm.public.Notification.where({ tenantId, userId }).all();
  return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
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
  return db.orm.public.Notification.where({ id: row.id }).updateFirst({
    isRead: true,
    readAt: new Date(),
  });
}
