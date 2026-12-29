import crypto from "node:crypto";
import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { UserRole } from "../../common/types/domain.js";
import { generateOpaqueToken } from "../../common/utils/crypto.js";
import { buildPaginationMeta } from "../../common/utils/pagination.js";
import { db, pgPool } from "../../config/database.js";
import { resolveMemberRequestNotificationsIfNonePending } from "../notifications/notifications.service.js";

export type ApplicationSortOrder = "latest" | "oldest";

export async function listApplications(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  options?: {
    status?: "PENDING" | "APPROVED" | "REJECTED";
    sort?: ApplicationSortOrder;
    search?: string;
    page?: number;
    limit?: number;
  }
) {
  const isAdmin = actor.role === "ADMIN" || actor.role === "SUPER_ADMIN";
  const all = isAdmin
    ? await db.orm.public.JoinRequest.where({ tenantId }).include("plan").all()
    : await db.orm.public.JoinRequest.where({ tenantId, userId: actor.userId })
        .include("plan")
        .all();

  const sortOrder: ApplicationSortOrder = options?.sort === "oldest" ? "oldest" : "latest";
  const searchQuery = options?.search?.trim().toLowerCase();

  const filtered = all.filter((item) => {
    if (options?.status && item.status !== options.status) return false;
    if (searchQuery) {
      const match =
        item.fullName.toLowerCase().includes(searchQuery) ||
        item.phone.includes(searchQuery) ||
        (item.email?.toLowerCase().includes(searchQuery) ?? false);
      if (!match) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (timeDiff !== 0) {
      return sortOrder === "oldest" ? timeDiff : -timeDiff;
    }
    return sortOrder === "oldest"
      ? a.id.localeCompare(b.id)
      : b.id.localeCompare(a.id);
  });

  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 10));
  const total = filtered.length;
  const start = (page - 1) * limit;

  return {
    items: filtered.slice(start, start + limit),
    meta: buildPaginationMeta(page, limit, total),
  };
}

export async function getApplicationById(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  applicationId: string
) {
  const appRecord = await db.orm.public.JoinRequest.where({
    id: applicationId,
    tenantId,
  })
    .include("plan")
    .first();

  if (!appRecord) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership application not found");
  }

  const isAdmin = actor.role === "ADMIN" || actor.role === "SUPER_ADMIN";
  if (!isAdmin && appRecord.userId !== actor.userId) {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, "Access denied");
  }

  return appRecord;
}

export async function approveApplication(
  tenantId: string,
  actorId: string,
  applicationId: string,
  input?: {
    planId?: string;
    startDate?: Date;
    notes?: string;
  },
  ipAddress?: string | null
) {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    const reqResult = await client.query<{
      id: string;
      tenantId: string;
      userId: string | null;
      fullName: string;
      phone: string;
      email: string | null;
      planId: string | null;
      preferredStartDate: Date | null;
      status: string;
    }>(
      `SELECT "id", "tenantId", "userId", "fullName", "phone", "email", "planId", "preferredStartDate", "status"
       FROM "public"."join_requests"
       WHERE "id" = $1 AND "tenantId" = $2
       FOR UPDATE`,
      [applicationId, tenantId]
    );

    const reqRecord = reqResult.rows[0];
    if (!reqRecord) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership application not found");
    }

    if (reqRecord.status !== "PENDING") {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        `Application has already been ${reqRecord.status.toLowerCase()}`
      );
    }

    const now = new Date();
    const updatedAppRes = await client.query(
      `UPDATE "public"."join_requests"
       SET "status" = 'APPROVED',
           "reviewedById" = $1,
           "reviewedAt" = $2,
           "notes" = COALESCE($3, "notes"),
           "updatedAt" = $2
       WHERE "id" = $4 AND "tenantId" = $5
       RETURNING *`,
      [actorId, now, input?.notes ?? null, applicationId, tenantId]
    );

    // Find or create member profile
    const existingMemberRes = await client.query<{ id: string; memberCode: string }>(
      `SELECT "id", "memberCode" FROM "public"."members"
       WHERE "tenantId" = $1 AND ("userId" = $2 OR "phone" = $3) AND "deletedAt" IS NULL
       LIMIT 1`,
      [tenantId, reqRecord.userId, reqRecord.phone]
    );

    let memberRow: Record<string, unknown>;
    if (existingMemberRes.rows[0]) {
      const updatedMem = await client.query(
        `UPDATE "public"."members"
         SET "userId" = COALESCE("userId", $1),
             "approvalStatus" = 'APPROVED',
             "updatedAt" = $2
         WHERE "id" = $3
         RETURNING *`,
        [reqRecord.userId, now, existingMemberRes.rows[0].id]
      );
      memberRow = updatedMem.rows[0]!;
    } else {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [tenantId]);
      const maxRes = await client.query<{ max_num: string | null }>(
        `SELECT MAX(NULLIF(regexp_replace("memberCode", '[^0-9]', '', 'g'), '')::int)::text AS max_num
         FROM "public"."members" WHERE "tenantId" = $1`,
        [tenantId]
      );
      const nextNum = Math.max(1001, Number(maxRes.rows[0]?.max_num ?? 1000) + 1);
      const memberCode = `IH-${nextNum}`;
      const memberId = crypto.randomUUID();
      const insertedMem = await client.query(
        `INSERT INTO "public"."members" (
           "id", "tenantId", "userId", "memberCode", "fullName", "phone", "email",
           "approvalStatus", "status", "createdAt", "updatedAt"
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'APPROVED', 'PENDING', $8, $8)
         RETURNING *`,
        [
          memberId,
          tenantId,
          reqRecord.userId,
          memberCode,
          reqRecord.fullName,
          reqRecord.phone,
          reqRecord.email,
          now,
        ]
      );
      memberRow = insertedMem.rows[0]!;
    }

    // Ensure stable membership card exists for the approved member
    const memberId = String(memberRow["id"]);
    const memberCode = String(memberRow["memberCode"]);
    const existingCard = await client.query(
      `SELECT "id" FROM "public"."membership_cards" WHERE "memberId" = $1 AND "tenantId" = $2 LIMIT 1`,
      [memberId, tenantId]
    );
    if (!existingCard.rows[0]) {
      await client.query(
        `INSERT INTO "public"."membership_cards" (
           "id", "tenantId", "memberId", "cardNumber", "qrToken", "status", "issuedAt", "createdAt", "updatedAt"
         ) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6, $6, $6)`,
        [
          crypto.randomUUID(),
          tenantId,
          memberId,
          `CARD-${memberCode}`,
          `ihf_qr_${generateOpaqueToken(24)}`,
          now,
        ]
      );
    }

    // Create pending membership for the selected plan & agreed start date (payment remains separate)
    const selectedPlanId = input?.planId ?? reqRecord.planId;
    let createdMembership: Record<string, unknown> | null = null;
    if (selectedPlanId) {
      const planRes = await client.query<{
        id: string;
        durationDays: number;
        priceBdt: string;
        registrationFeeBdt: string;
      }>(
        `SELECT "id", "durationDays", "priceBdt", "registrationFeeBdt"
         FROM "public"."membership_plans"
         WHERE "id" = $1 AND "tenantId" = $2 AND "isActive" = true`,
        [selectedPlanId, tenantId]
      );
      const plan = planRes.rows[0];
      if (plan) {
        const settingsRes = await client.query<{ gracePeriodDays: number }>(
          `SELECT "gracePeriodDays" FROM "public"."gym_settings" WHERE "tenantId" = $1 LIMIT 1`,
          [tenantId]
        );
        const graceDays = settingsRes.rows[0]?.gracePeriodDays ?? 3;
        const startDate = input?.startDate ?? reqRecord.preferredStartDate ?? now;
        const endDate = new Date(startDate.getTime() + plan.durationDays * 86_400_000);
        const graceEndDate = new Date(endDate.getTime() + graceDays * 86_400_000);
        const pkgFee = Number(plan.priceBdt);
        const regFee = Number(plan.registrationFeeBdt);
        const totalPayable = pkgFee + regFee;
        const memshipRes = await client.query(
          `INSERT INTO "public"."memberships" (
             "id", "tenantId", "memberId", "planId", "status", "paymentStatus",
             "startDate", "endDate", "graceEndDate",
             "packageFeeBdt", "registrationFeeBdt", "discountBdt",
             "totalPayableBdt", "paidAmountBdt", "dueAmountBdt",
             "notes", "createdAt", "updatedAt"
           ) VALUES ($1, $2, $3, $4, 'PENDING', $5, $6, $7, $8, $9, $10, 0, $11, 0, $11, $12, $13, $13)
           RETURNING *`,
          [
            crypto.randomUUID(),
            tenantId,
            memberId,
            plan.id,
            totalPayable === 0 ? "PAID" : "UNPAID",
            startDate,
            endDate,
            graceEndDate,
            pkgFee,
            regFee,
            totalPayable,
            `Created upon application approval (${applicationId})`,
            now,
          ]
        );
        createdMembership = memshipRes.rows[0] ?? null;
      }
    }

    // Promote user role to MEMBER within this gym tenant
    if (reqRecord.userId) {
      await client.query(
        `UPDATE "public"."users"
         SET "role" = 'MEMBER', "updatedAt" = $1
         WHERE "id" = $2 AND "tenantId" = $3 AND "role" = 'USER'`,
        [now, reqRecord.userId, tenantId]
      );

      await client.query(
        `INSERT INTO "public"."notifications" (
           "id", "tenantId", "userId", "title", "body", "type", "isRead", "createdAt"
         ) VALUES ($1, $2, $3, $4, $5, 'JOIN_REQUEST', false, $6)`,
        [
          crypto.randomUUID(),
          tenantId,
          reqRecord.userId,
          "Membership Application Approved",
          "Your gym membership application has been approved. You now have Member Portal and ID Card access.",
          now,
        ]
      );
    }

    await client.query(
      `INSERT INTO "public"."audit_logs" (
         "id", "tenantId", "actorId", "action", "entityType", "entityId", "ipAddress", "createdAt"
       ) VALUES ($1, $2, $3, 'JOIN_REQUEST_APPROVED', 'JoinRequest', $4, $5, $6)`,
      [crypto.randomUUID(), tenantId, actorId, applicationId, ipAddress ?? null, now]
    );

    await client.query("COMMIT");

    await resolveMemberRequestNotificationsIfNonePending(tenantId);

    return {
      application: updatedAppRes.rows[0],
      member: memberRow,
      membership: createdMembership,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function rejectApplication(
  tenantId: string,
  actorId: string,
  applicationId: string,
  rejectionReason?: string,
  ipAddress?: string | null
) {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    const reqResult = await client.query<{
      id: string;
      userId: string | null;
      status: string;
    }>(
      `SELECT "id", "userId", "status"
       FROM "public"."join_requests"
       WHERE "id" = $1 AND "tenantId" = $2
       FOR UPDATE`,
      [applicationId, tenantId]
    );

    const reqRecord = reqResult.rows[0];
    if (!reqRecord) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership application not found");
    }

    if (reqRecord.status !== "PENDING") {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        `Application has already been ${reqRecord.status.toLowerCase()}`
      );
    }

    const now = new Date();
    const updatedAppRes = await client.query(
      `UPDATE "public"."join_requests"
       SET "status" = 'REJECTED',
           "reviewedById" = $1,
           "reviewedAt" = $2,
           "notes" = COALESCE($3, "notes"),
           "updatedAt" = $2
       WHERE "id" = $4 AND "tenantId" = $5
       RETURNING *`,
      [actorId, now, rejectionReason ?? null, applicationId, tenantId]
    );

    if (reqRecord.userId) {
      await client.query(
        `INSERT INTO "public"."notifications" (
           "id", "tenantId", "userId", "title", "body", "type", "isRead", "createdAt"
         ) VALUES ($1, $2, $3, $4, $5, 'JOIN_REQUEST', false, $6)`,
        [
          crypto.randomUUID(),
          tenantId,
          reqRecord.userId,
          "Membership Application Rejected",
          rejectionReason
            ? `Your membership application was rejected. Reason: ${rejectionReason}`
            : "Your membership application was rejected. Please contact reception for details.",
          now,
        ]
      );
    }

    await client.query(
      `INSERT INTO "public"."audit_logs" (
         "id", "tenantId", "actorId", "action", "entityType", "entityId", "ipAddress", "createdAt"
       ) VALUES ($1, $2, $3, 'JOIN_REQUEST_REJECTED', 'JoinRequest', $4, $5, $6)`,
      [crypto.randomUUID(), tenantId, actorId, applicationId, ipAddress ?? null, now]
    );

    await client.query("COMMIT");

    await resolveMemberRequestNotificationsIfNonePending(tenantId);

    return {
      application: updatedAppRes.rows[0],
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
