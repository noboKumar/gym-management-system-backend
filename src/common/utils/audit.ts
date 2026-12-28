import { db } from "../../config/database.js";
import { logger } from "../../config/logger.js";

type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface AuditLogInput {
  tenantId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: { [key: string]: JsonValue };
  ipAddress?: string | null;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await db.orm.public.AuditLog.create({
      tenantId: input.tenantId,
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? undefined,
      ipAddress: input.ipAddress ?? null,
    });
  } catch (err) {
    logger.error({ err, action: input.action }, "Failed to record audit log");
  }
}
