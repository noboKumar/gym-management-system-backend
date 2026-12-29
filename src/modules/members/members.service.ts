import crypto from "node:crypto";
import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type {
  ApprovalStatus,
  MembershipStatus,
  PaymentMethod,
  PaymentStatus,
  UserRole,
} from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { generateOpaqueToken } from "../../common/utils/crypto.js";
import { toNumber } from "../../common/utils/money.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import {
  notifyAdminsOfNewMemberRequest,
  resolveMemberRequestNotificationsIfNonePending,
} from "../notifications/notifications.service.js";
import { ensurePermanentMemberCard } from "../membership-cards/membership-cards.service.js";
import { db, pgPool } from "../../config/database.js";

async function generateNextMemberCode(tenantId: string): Promise<string> {
  const maxRes = await pgPool.query<{ max_num: string | null }>(
    `SELECT MAX(NULLIF(regexp_replace("memberCode", '[^0-9]', '', 'g'), '')::int)::text AS max_num
     FROM "public"."members" WHERE "tenantId" = $1`,
    [tenantId]
  );
  const nextNumber = Math.max(1001, Number(maxRes.rows[0]?.max_num ?? 1000) + 1);
  return `IH-${nextNumber}`;
}

export async function listMembers(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  params: PaginationParams & {
    status?: MembershipStatus;
    approvalStatus?: ApprovalStatus;
    assignedTrainerId?: string;
    paymentStatus?: PaymentStatus;
    expiryBucket?: "today" | "3d" | "7d" | "expired";
  }
) {
  let trainerScopeId: string | undefined;
  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({
      userId: actor.userId,
      tenantId,
    }).first();
    if (!trainer) {
      return {
        items: [],
        meta: {
          ...buildPaginationMeta(params.page, params.limit, 0),
          stats: {
            totalApproved: 0,
            activeCount: 0,
            frozenCount: 0,
            expiredCount: 0,
            withDuesCount: 0,
          },
        },
      };
    }
    trainerScopeId = trainer.id;
  }

  const [allMembers, allMemberships] = await Promise.all([
    db.orm.public.Member.where({ tenantId }).include("assignedTrainer").all(),
    db.orm.public.Membership.where({ tenantId }).include("plan").all(),
  ]);

  const membershipsByMember = new Map<string, typeof allMemberships>();
  for (const ms of allMemberships) {
    const list = membershipsByMember.get(ms.memberId) ?? [];
    list.push(ms);
    membershipsByMember.set(ms.memberId, list);
  }

  const targetApproval: ApprovalStatus = params.approvalStatus ?? "APPROVED";
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setUTCHours(23, 59, 59, 999);
  const in3Days = new Date(endOfToday.getTime() + 3 * 86_400_000);
  const in7Days = new Date(endOfToday.getTime() + 7 * 86_400_000);

  const enriched = allMembers
    .filter((m) => {
      if (m.deletedAt !== null) return false;
      if (trainerScopeId && m.assignedTrainerId !== trainerScopeId) return false;
      if (m.approvalStatus !== targetApproval) return false;
      return true;
    })
    .map((m) => {
      const mShips = (membershipsByMember.get(m.id) ?? []).sort(
        (a, b) => b.endDate.getTime() - a.endDate.getTime()
      );
      const currentMembership = mShips[0] ?? null;
      const totalChargedBdt = mShips.reduce((s, ms) => s + toNumber(ms.totalPayableBdt), 0);
      const totalPaidBdt = mShips.reduce((s, ms) => s + toNumber(ms.paidAmountBdt), 0);
      const outstandingDueBdt = mShips.reduce((s, ms) => s + toNumber(ms.dueAmountBdt), 0);
      const paymentStatus: PaymentStatus = currentMembership
        ? currentMembership.paymentStatus
        : outstandingDueBdt > 0
          ? "UNPAID"
          : "PAID";
      const effectiveStatus: MembershipStatus = currentMembership?.status ?? m.status;
      const expiryDate = currentMembership?.endDate ?? null;

      return {
        ...m,
        status: effectiveStatus,
        currentMembership,
        expiryDate,
        totalChargedBdt,
        totalPaidBdt,
        outstandingDueBdt,
        paymentStatus,
      };
    });

  const stats = {
    totalApproved: enriched.length,
    activeCount: enriched.filter((m) => m.status === "ACTIVE").length,
    frozenCount: enriched.filter((m) => m.status === "FROZEN").length,
    expiredCount: enriched.filter(
      (m) => m.status === "EXPIRED" || (m.expiryDate !== null && m.expiryDate < now)
    ).length,
    withDuesCount: enriched.filter((m) => m.outstandingDueBdt > 0).length,
  };

  const filtered = enriched.filter((m) => {
    if (params.status && m.status !== params.status) return false;
    if (params.assignedTrainerId && m.assignedTrainerId !== params.assignedTrainerId) return false;
    if (params.paymentStatus && m.paymentStatus !== params.paymentStatus) return false;

    if (params.expiryBucket) {
      if (!m.expiryDate) return false;
      if (params.expiryBucket === "expired" && !(m.status === "EXPIRED" || m.expiryDate < now)) {
        return false;
      }
      if (
        params.expiryBucket === "today" &&
        !(m.expiryDate >= now && m.expiryDate <= endOfToday)
      ) {
        return false;
      }
      if (params.expiryBucket === "3d" && !(m.expiryDate >= now && m.expiryDate <= in3Days)) {
        return false;
      }
      if (params.expiryBucket === "7d" && !(m.expiryDate >= now && m.expiryDate <= in7Days)) {
        return false;
      }
    }

    if (params.search) {
      const q = params.search.toLowerCase();
      const match =
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.includes(q) ||
        (m.email?.toLowerCase().includes(q) ?? false);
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
  return {
    items: filtered.slice(start, start + params.limit),
    meta: {
      ...buildPaginationMeta(params.page, params.limit, total),
      stats,
    },
  };
}

export async function getMemberById(
  tenantId: string,
  memberId: string,
  actor: { userId: string; role: UserRole }
) {
  const member = await db.orm.public.Member.where({ id: memberId, tenantId })
    .include("assignedTrainer")
    .first();

  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  if (actor.role === "MEMBER" && member.userId !== actor.userId) {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only access your own member profile");
  }

  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({
      userId: actor.userId,
      tenantId,
    }).first();
    if (!trainer || member.assignedTrainerId !== trainer.id) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "Member is not assigned to you");
    }
  }

  const [memberships, payments, attendanceSessions, ptEnrollments, card, settings] =
    await Promise.all([
      db.orm.public.Membership.where({ tenantId, memberId: member.id })
        .include("plan")
        .all(),
      db.orm.public.Payment.where({ tenantId, memberId: member.id }).all(),
      db.orm.public.AttendanceSession.where({ tenantId, memberId: member.id }).all(),
      db.orm.public.PtEnrollment.where({ tenantId, memberId: member.id })
        .include("package")
        .include("trainer")
        .all(),
      db.orm.public.MembershipCard.where({ tenantId, memberId: member.id }).first(),
      db.orm.public.GymSettings.where({ tenantId }).first(),
    ]);

  const sortedMemberships = memberships.sort(
    (a, b) => b.endDate.getTime() - a.endDate.getTime()
  );
  const sortedPayments = payments.sort(
    (a, b) => b.paidAt.getTime() - a.paidAt.getTime()
  );
  const sortedAttendance = attendanceSessions
    .filter((s) => s.state !== "REJECTED")
    .sort((a, b) => b.checkInAt.getTime() - a.checkInAt.getTime());

  const totalChargedBdt = sortedMemberships.reduce(
    (sum, ms) => sum + toNumber(ms.totalPayableBdt),
    0
  );
  const totalPaidBdt = sortedMemberships.reduce(
    (sum, ms) => sum + toNumber(ms.paidAmountBdt),
    0
  );
  const outstandingDueBdt = sortedMemberships.reduce(
    (sum, ms) => sum + toNumber(ms.dueAmountBdt),
    0
  );
  const currentMembership = sortedMemberships[0] ?? null;

  return {
    ...member,
    memberships: sortedMemberships,
    payments: sortedPayments,
    attendanceSessions: sortedAttendance,
    ptEnrollments,
    card: card
      ? {
          id: card.id,
          cardNumber: card.cardNumber,
          qrToken: card.qrToken,
          status: card.status,
          issuedAt: card.issuedAt,
          branding: settings
            ? {
                gymName: settings.gymName,
                logoUrl: settings.logoUrl,
                tagline: settings.tagline,
              }
            : null,
        }
      : null,
    financialSummary: {
      totalChargedBdt,
      totalPaidBdt,
      outstandingDueBdt,
      lastPaymentAt: sortedPayments[0]?.paidAt ?? null,
      paymentStatus: currentMembership?.paymentStatus ?? (outstandingDueBdt > 0 ? "UNPAID" : "PAID"),
    },
  };
}

export async function getMyMemberProfile(tenantId: string, userId: string) {
  const member = await db.orm.public.Member.where({ userId, tenantId })
    .include("assignedTrainer")
    .include("memberships")
    .first();
  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
  }
  return member;
}

export async function acknowledgeMemberWelcome(
  tenantId: string,
  userId: string,
  ipAddress?: string | null
) {
  const member = await db.orm.public.Member.where({ userId, tenantId }).first();
  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
  }

  if (member.approvalStatus !== "APPROVED") {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      "Welcome acknowledgement requires an approved member account"
    );
  }

  if (member.welcomeAcknowledgedAt !== null) {
    return {
      acknowledged: true,
      welcomeAcknowledgedAt: member.welcomeAcknowledgedAt,
    };
  }

  const now = new Date();
  await db.orm.public.Member.where({ id: member.id }).updateFirst({
    welcomeAcknowledgedAt: now,
  });

  await recordAuditLog({
    tenantId,
    actorId: userId,
    action: "MEMBER_WELCOME_ACKNOWLEDGED",
    entityType: "Member",
    entityId: member.id,
    ipAddress,
  });

  return {
    acknowledged: true,
    welcomeAcknowledgedAt: now,
  };
}

export async function createMember(
  tenantId: string,
  actorId: string,
  input: {
    userId?: string;
    fullName: string;
    phone: string;
    email?: string;
    photoUrl?: string;
    gender?: string;
    dateOfBirth?: Date;
    address?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    assignedTrainerId?: string;
    notes?: string;
    autoApprove: boolean;
  },
  ipAddress?: string | null
) {
  const phone = normalizeBDPhone(input.phone);
  if (!phone) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
  }

  const existing = await db.orm.public.Member.where({ tenantId, phone }).first();
  if (existing && existing.deletedAt === null) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Member with this mobile number already exists");
  }

  const emergencyPhone = input.emergencyContactPhone
    ? normalizeBDPhone(input.emergencyContactPhone)
    : null;

  const memberCode = await generateNextMemberCode(tenantId);

  const created = await db.orm.public.Member.create({
    tenantId,
    userId: input.userId ?? null,
    memberCode,
    fullName: input.fullName,
    phone,
    email: input.email?.toLowerCase() ?? null,
    photoUrl: input.photoUrl ?? null,
    gender: input.gender ?? null,
    dateOfBirth: input.dateOfBirth ?? null,
    address: input.address ?? null,
    emergencyContactName: input.emergencyContactName ?? null,
    emergencyContactPhone: emergencyPhone,
    assignedTrainerId: input.assignedTrainerId ?? null,
    notes: input.notes ?? null,
    approvalStatus: input.autoApprove ? "APPROVED" : "PENDING",
    status: "PENDING",
  });

  if (input.autoApprove) {
    await ensurePermanentMemberCard(tenantId, created.id, created.memberCode);
  }

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBER_CREATED",
    entityType: "Member",
    entityId: created.id,
    metadata: { memberCode },
    ipAddress,
  });

  return created;
}

export async function registerWalkInMember(
  tenantId: string,
  actorId: string,
  input: {
    fullName: string;
    phone: string;
    email?: string;
    gender?: string;
    dateOfBirth?: Date;
    address?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    planId: string;
    startDate: Date;
    discountBdt: number;
    includeRegistrationFee: boolean;
    initialPaymentBdt: number;
    paymentMethod: PaymentMethod;
    transactionRef?: string;
    senderMobile?: string;
    verifyPaymentImmediately: boolean;
    notes?: string;
  },
  ipAddress?: string | null
) {
  const phone = normalizeBDPhone(input.phone);
  if (!phone) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
  }

  const emergencyPhone = input.emergencyContactPhone
    ? normalizeBDPhone(input.emergencyContactPhone)
    : null;
  const senderMobile = input.senderMobile ? normalizeBDPhone(input.senderMobile) : null;

  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    const dupPhone = await client.query<{ id: string }>(
      `SELECT "id" FROM "public"."members" WHERE "tenantId" = $1 AND "phone" = $2 AND "deletedAt" IS NULL LIMIT 1`,
      [tenantId, phone]
    );
    if (dupPhone.rows[0]) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        "A member with this Bangladeshi mobile number already exists in this gym"
      );
    }

    const planRes = await client.query<{
      id: string;
      name: string;
      durationDays: number;
      priceBdt: string;
      registrationFeeBdt: string;
    }>(
      `SELECT "id", "name", "durationDays", "priceBdt", "registrationFeeBdt"
       FROM "public"."membership_plans"
       WHERE "id" = $1 AND "tenantId" = $2 AND "isActive" = true`,
      [input.planId, tenantId]
    );
    const plan = planRes.rows[0];
    if (!plan) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership plan not found or inactive");
    }

    const settingsRes = await client.query<{ gracePeriodDays: number }>(
      `SELECT "gracePeriodDays" FROM "public"."gym_settings" WHERE "tenantId" = $1 LIMIT 1`,
      [tenantId]
    );
    const graceDays = settingsRes.rows[0]?.gracePeriodDays ?? 3;

    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [tenantId]);
    const maxRes = await client.query<{ max_num: string | null }>(
      `SELECT MAX(NULLIF(regexp_replace("memberCode", '[^0-9]', '', 'g'), '')::int)::text AS max_num
       FROM "public"."members" WHERE "tenantId" = $1`,
      [tenantId]
    );
    const memberCode = `IH-${Math.max(1001, Number(maxRes.rows[0]?.max_num ?? 1000) + 1)}`;
    const memberId = crypto.randomUUID();
    const now = new Date();

    const pkgFee = Number(plan.priceBdt);
    const regFee = input.includeRegistrationFee ? Number(plan.registrationFeeBdt) : 0;
    const totalPayable = Math.max(0, pkgFee + regFee - input.discountBdt);

    const isMfs =
      input.paymentMethod === "BKASH" ||
      input.paymentMethod === "NAGAD" ||
      input.paymentMethod === "ROCKET";
    const isPaymentVerified =
      input.initialPaymentBdt > 0 && (!isMfs || input.verifyPaymentImmediately);
    const verifiedPaid = isPaymentVerified
      ? Math.min(totalPayable, input.initialPaymentBdt)
      : 0;
    const dueAmount = Math.max(0, totalPayable - verifiedPaid);

    const paymentStatus: PaymentStatus =
      totalPayable === 0 || dueAmount === 0
        ? "PAID"
        : verifiedPaid > 0
          ? "PARTIALLY_PAID"
          : "UNPAID";

    const membershipStatus: MembershipStatus =
      verifiedPaid > 0 || totalPayable === 0 ? "ACTIVE" : "PENDING";

    const memberRes = await client.query(
      `INSERT INTO "public"."members" (
         "id", "tenantId", "memberCode", "fullName", "phone", "email",
         "gender", "dateOfBirth", "address", "emergencyContactName", "emergencyContactPhone",
         "approvalStatus", "status", "notes", "createdAt", "updatedAt"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'APPROVED', $12, $13, $14, $14)
       RETURNING *`,
      [
        memberId,
        tenantId,
        memberCode,
        input.fullName,
        phone,
        input.email?.toLowerCase() ?? null,
        input.gender ?? null,
        input.dateOfBirth ?? null,
        input.address ?? null,
        input.emergencyContactName ?? null,
        emergencyPhone,
        membershipStatus,
        input.notes ?? null,
        now,
      ]
    );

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

    const endDate = new Date(input.startDate.getTime() + plan.durationDays * 86_400_000);
    const graceEndDate = new Date(endDate.getTime() + graceDays * 86_400_000);
    const membershipId = crypto.randomUUID();

    const membershipRes = await client.query(
      `INSERT INTO "public"."memberships" (
         "id", "tenantId", "memberId", "planId", "status", "paymentStatus",
         "startDate", "endDate", "graceEndDate",
         "packageFeeBdt", "registrationFeeBdt", "discountBdt",
         "totalPayableBdt", "paidAmountBdt", "dueAmountBdt",
         "notes", "createdAt", "updatedAt"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17)
       RETURNING *`,
      [
        membershipId,
        tenantId,
        memberId,
        plan.id,
        membershipStatus,
        paymentStatus,
        input.startDate,
        endDate,
        graceEndDate,
        pkgFee,
        regFee,
        input.discountBdt,
        totalPayable,
        verifiedPaid,
        dueAmount,
        input.notes ?? null,
        now,
      ]
    );

    let paymentRow: Record<string, unknown> | null = null;
    if (input.initialPaymentBdt > 0) {
      const receiptNumber = `RCP-${now.getUTCFullYear()}-${String(Date.now()).slice(-6)}`;
      const paymentRes = await client.query(
        `INSERT INTO "public"."payments" (
           "id", "tenantId", "memberId", "membershipId", "purpose", "method",
           "amountBdt", "refundedAmountBdt", "transactionRef", "senderMobile",
           "verificationStatus", "verifiedById", "verifiedAt", "receiptNumber",
           "paidAt", "notes", "createdAt", "updatedAt"
         ) VALUES ($1, $2, $3, $4, 'MEMBERSHIP', $5, $6, 0, $7, $8, $9, $10, $11, $12, $13, $14, $13, $13)
         RETURNING *`,
        [
          crypto.randomUUID(),
          tenantId,
          memberId,
          membershipId,
          input.paymentMethod,
          input.initialPaymentBdt,
          input.transactionRef ?? null,
          senderMobile,
          isPaymentVerified ? "VERIFIED" : "PENDING_VERIFICATION",
          isPaymentVerified ? actorId : null,
          isPaymentVerified ? now : null,
          receiptNumber,
          now,
          input.notes ?? null,
        ]
      );
      paymentRow = paymentRes.rows[0] ?? null;
    }

    await client.query(
      `INSERT INTO "public"."audit_logs" (
         "id", "tenantId", "actorId", "action", "entityType", "entityId", "ipAddress", "createdAt"
       ) VALUES ($1, $2, $3, 'WALK_IN_MEMBER_REGISTERED', 'Member', $4, $5, $6)`,
      [crypto.randomUUID(), tenantId, actorId, memberId, ipAddress ?? null, now]
    );

    await client.query("COMMIT");

    return {
      member: memberRes.rows[0],
      membership: membershipRes.rows[0],
      payment: paymentRow,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateMember(
  tenantId: string,
  actorId: string,
  memberId: string,
  input: Partial<{
    userId: string;
    fullName: string;
    phone: string;
    email: string;
    photoUrl: string;
    gender: string;
    dateOfBirth: Date;
    address: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    assignedTrainerId: string;
    notes: string;
  }>,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
  if (!existing || existing.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  let phone: string | undefined;
  if (input.phone) {
    const normalized = normalizeBDPhone(input.phone);
    if (!normalized) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
    }
    phone = normalized;
  }

  const emergencyPhone = input.emergencyContactPhone
    ? normalizeBDPhone(input.emergencyContactPhone)
    : undefined;

  const updated = await db.orm.public.Member.where({ id: memberId }).updateFirst({
    ...(input.userId !== undefined ? { userId: input.userId } : {}),
    ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    ...(phone !== undefined ? { phone } : {}),
    ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
    ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
    ...(input.gender !== undefined ? { gender: input.gender } : {}),
    ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
    ...(input.address !== undefined ? { address: input.address } : {}),
    ...(input.emergencyContactName !== undefined
      ? { emergencyContactName: input.emergencyContactName }
      : {}),
    ...(emergencyPhone !== undefined ? { emergencyContactPhone: emergencyPhone } : {}),
    ...(input.assignedTrainerId !== undefined
      ? { assignedTrainerId: input.assignedTrainerId }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBER_UPDATED",
    entityType: "Member",
    entityId: memberId,
    ipAddress,
  });

  return updated;
}

export async function setMemberApproval(
  tenantId: string,
  actorId: string,
  memberId: string,
  approvalStatus: "APPROVED" | "REJECTED",
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
  if (!existing || existing.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  const updated = await db.orm.public.Member.where({ id: memberId }).updateFirst({
    approvalStatus,
  });

  if (approvalStatus === "APPROVED") {
    await ensurePermanentMemberCard(tenantId, existing.id, existing.memberCode);
  }

  await recordAuditLog({
    tenantId,
    actorId,
    action: `MEMBER_${approvalStatus}`,
    entityType: "Member",
    entityId: memberId,
    ipAddress,
  });

  return updated;
}

export async function deleteMember(
  tenantId: string,
  actorId: string,
  memberId: string,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
  if (!existing || existing.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  await db.orm.public.Member.where({ id: memberId }).updateFirst({
    deletedAt: new Date(),
    status: "SUSPENDED",
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBER_DELETED",
    entityType: "Member",
    entityId: memberId,
    ipAddress,
  });
}

export async function submitJoinRequest(
  tenantId: string,
  userId: string,
  input: {
    fullName: string;
    phone: string;
    email?: string;
    planId?: string;
    preferredStartDate?: Date;
    notes?: string;
  }
) {
  const phone = normalizeBDPhone(input.phone);
  if (!phone) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
  }

  const existingPending = await db.orm.public.JoinRequest.where({
    tenantId,
    userId,
    status: "PENDING",
  }).first();
  if (existingPending) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      "You already have a pending membership application for this gym"
    );
  }

  const created = await db.orm.public.JoinRequest.create({
    tenantId,
    userId,
    fullName: input.fullName,
    phone,
    email: input.email?.toLowerCase() ?? null,
    planId: input.planId ?? null,
    preferredStartDate: input.preferredStartDate ?? null,
    notes: input.notes ?? null,
    status: "PENDING",
  });

  await notifyAdminsOfNewMemberRequest(tenantId, {
    id: created.id,
    fullName: created.fullName,
  });

  return created;
}

export async function listJoinRequests(
  tenantId: string,
  actor: { userId: string; role: UserRole }
) {
  if (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") {
    return db.orm.public.JoinRequest.where({ tenantId }).include("plan").all();
  }
  return db.orm.public.JoinRequest.where({ tenantId, userId: actor.userId })
    .include("plan")
    .all();
}

export async function reviewJoinRequest(
  tenantId: string,
  actorId: string,
  requestId: string,
  input: { decision: "APPROVED" | "REJECTED"; notes?: string },
  ipAddress?: string | null
) {
  const reqRecord = await db.orm.public.JoinRequest.where({ id: requestId, tenantId }).first();
  if (!reqRecord) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Join request not found");
  }
  if (reqRecord.status !== "PENDING") {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Join request has already been reviewed");
  }

  const updated = await db.orm.public.JoinRequest.where({ id: requestId }).updateFirst({
    status: input.decision,
    reviewedById: actorId,
    reviewedAt: new Date(),
    ...(input.notes ? { notes: input.notes } : {}),
  });

  if (input.decision === "APPROVED") {
    const existingMember =
      (reqRecord.userId
        ? await db.orm.public.Member.where({ tenantId, userId: reqRecord.userId }).first()
        : null) ??
      (await db.orm.public.Member.where({
        tenantId,
        phone: reqRecord.phone,
      }).first());

    if (!existingMember) {
      const memberCode = await generateNextMemberCode(tenantId);
      const createdMember = await db.orm.public.Member.create({
        tenantId,
        userId: reqRecord.userId,
        memberCode,
        fullName: reqRecord.fullName,
        phone: reqRecord.phone,
        email: reqRecord.email,
        approvalStatus: "APPROVED",
        status: "PENDING",
      });
      await ensurePermanentMemberCard(tenantId, createdMember.id, createdMember.memberCode);
    } else {
      await db.orm.public.Member.where({ id: existingMember.id }).updateFirst({
        userId: reqRecord.userId ?? existingMember.userId,
        approvalStatus: "APPROVED",
      });
      await ensurePermanentMemberCard(tenantId, existingMember.id, existingMember.memberCode);
    }
    if (reqRecord.userId) {
      await db.orm.public.User.where({ id: reqRecord.userId }).updateFirst({
        role: "MEMBER",
      });
    }
  }

  if (reqRecord.userId) {
    await db.orm.public.Notification.create({
      tenantId,
      userId: reqRecord.userId,
      type: "JOIN_REQUEST",
      title:
        input.decision === "APPROVED"
          ? "Membership Application Approved"
          : "Membership Application Rejected",
      body:
        input.decision === "APPROVED"
          ? "Your gym membership application has been approved. You now have Member Portal access."
          : `Your membership application was rejected.${input.notes ? ` Reason: ${input.notes}` : ""}`,
      isRead: false,
    });
  }

  await recordAuditLog({
    tenantId,
    actorId,
    action: `JOIN_REQUEST_${input.decision}`,
    entityType: "JoinRequest",
    entityId: requestId,
    ipAddress,
  });

  await resolveMemberRequestNotificationsIfNonePending(tenantId);

  return updated;
}
