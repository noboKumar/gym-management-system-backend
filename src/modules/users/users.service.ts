import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { AccountStatus, UserRole } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { hashPassword } from "../../common/utils/crypto.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { db } from "../../config/database.js";

function sanitizeUser(u: {
  id: string;
  tenantId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
  status: AccountStatus;
  lastLoginAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: u.id,
    tenantId: u.tenantId,
    email: u.email,
    phone: u.phone,
    fullName: u.fullName,
    role: u.role,
    status: u.status,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
}

export async function listUsers(
  tenantId: string,
  params: PaginationParams & { role?: UserRole; status?: AccountStatus }
) {
  const all = await db.orm.public.User.where({ tenantId }).all();
  const filtered = all.filter((u) => {
    if (u.deletedAt !== null) return false;
    if (params.role && u.role !== params.role) return false;
    if (params.status && u.status !== params.status) return false;
    if (params.search) {
      const q = params.search.toLowerCase();
      const match =
        u.fullName.toLowerCase().includes(q) ||
        (u.email?.toLowerCase().includes(q) ?? false) ||
        (u.phone?.includes(q) ?? false);
      if (!match) return false;
    }
    return true;
  });

  filtered.sort((a, b) =>
    params.sortOrder === "asc"
      ? a.createdAt.getTime() - b.createdAt.getTime()
      : b.createdAt.getTime() - a.createdAt.getTime()
  );

  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  const items = filtered.slice(start, start + params.limit).map(sanitizeUser);

  return {
    items,
    meta: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function createUser(
  tenantId: string,
  actorId: string,
  input: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    role: "ADMIN" | "TRAINER" | "MEMBER" | "USER";
  },
  ipAddress?: string | null
) {
  const email = input.email ? input.email.toLowerCase() : null;
  const phone = input.phone ? normalizeBDPhone(input.phone) : null;

  if (email) {
    const existing = await db.orm.public.User.where({ tenantId, email }).first();
    if (existing) throw new AppError(409, ERROR_CODES.CONFLICT, "Email already in use");
  }
  if (phone) {
    const existing = await db.orm.public.User.where({ tenantId, phone }).first();
    if (existing) throw new AppError(409, ERROR_CODES.CONFLICT, "Mobile number already in use");
  }

  const passwordHash = await hashPassword(input.password);
  const created = await db.orm.public.User.create({
    tenantId,
    email,
    phone,
    passwordHash,
    fullName: input.fullName,
    role: input.role,
    status: "ACTIVE",
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "USER_CREATED",
    entityType: "User",
    entityId: created.id,
    metadata: { role: input.role },
    ipAddress,
  });

  return sanitizeUser(created);
}

export async function updateUserStatus(
  tenantId: string,
  actorId: string,
  targetUserId: string,
  status: AccountStatus,
  ipAddress?: string | null
) {
  const user = await db.orm.public.User.where({ id: targetUserId, tenantId }).first();
  if (!user || user.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found");
  }

  if (user.id === actorId && status !== "ACTIVE") {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "You cannot deactivate your own account");
  }

  const updated = await db.orm.public.User.where({ id: targetUserId }).updateFirst({ status });
  if (!updated) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found");
  }

  if (status !== "ACTIVE") {
    await db.orm.public.Session.where({ userId: targetUserId, tenantId }).updateAndCount({
      revokedAt: new Date(),
    });
  }

  await recordAuditLog({
    tenantId,
    actorId,
    action: "USER_STATUS_UPDATED",
    entityType: "User",
    entityId: targetUserId,
    metadata: { status },
    ipAddress,
  });

  return sanitizeUser(updated);
}
