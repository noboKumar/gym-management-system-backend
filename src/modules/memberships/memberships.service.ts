import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type {
  MembershipStatus,
  PaymentMethod,
  PaymentStatus,
} from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { toDecimal, toNumber } from "../../common/utils/money.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { db } from "../../config/database.js";

function addDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export async function listMemberships(
  tenantId: string,
  params: PaginationParams & {
    status?: MembershipStatus;
    paymentStatus?: PaymentStatus;
    bucket?: "today" | "3d" | "7d" | "expired" | "dues" | "grace";
    memberId?: string;
  }
) {
  const all = await db.orm.public.Membership.where({ tenantId })
    .include("member")
    .include("plan")
    .all();

  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setUTCHours(23, 59, 59, 999);
  const in3Days = addDays(endOfToday, 3);
  const in7Days = addDays(endOfToday, 7);

  const filtered = all.filter((m) => {
    if (params.memberId && m.memberId !== params.memberId) return false;
    if (params.status && m.status !== params.status) return false;
    if (params.paymentStatus && m.paymentStatus !== params.paymentStatus) return false;

    if (params.bucket) {
      const due = toNumber(m.dueAmountBdt);
      if (params.bucket === "dues") return due > 0;
      if (params.bucket === "expired") return m.status === "EXPIRED" || m.endDate < now;
      if (params.bucket === "today") return m.endDate >= now && m.endDate <= endOfToday;
      if (params.bucket === "3d") return m.endDate >= now && m.endDate <= in3Days;
      if (params.bucket === "7d") return m.endDate >= now && m.endDate <= in7Days;
      if (params.bucket === "grace") {
        return (
          m.endDate < now &&
          m.graceEndDate !== null &&
          m.graceEndDate >= now &&
          m.status === "ACTIVE"
        );
      }
    }

    if (params.search && m.member) {
      const q = params.search.toLowerCase();
      const match =
        m.member.fullName.toLowerCase().includes(q) ||
        m.member.memberCode.toLowerCase().includes(q) ||
        m.member.phone.includes(q);
      if (!match) return false;
    }

    return true;
  });

  filtered.sort((a, b) =>
    params.sortOrder === "asc"
      ? a.endDate.getTime() - b.endDate.getTime()
      : b.createdAt.getTime() - a.createdAt.getTime()
  );

  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  return {
    items: filtered.slice(start, start + params.limit),
    meta: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function createMembership(
  tenantId: string,
  actorId: string,
  input: {
    memberId: string;
    planId: string;
    startDate: Date;
    discountBdt: number;
    includeRegistrationFee: boolean;
    activateImmediately: boolean;
    notes?: string;
  },
  ipAddress?: string | null
) {
  const member = await db.orm.public.Member.where({ id: input.memberId, tenantId }).first();
  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  const plan = await db.orm.public.MembershipPlan.where({ id: input.planId, tenantId }).first();
  if (!plan || !plan.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership plan not found or inactive");
  }

  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const graceDays = settings?.gracePeriodDays ?? 3;

  const packageFee = toNumber(plan.priceBdt);
  const regFee = input.includeRegistrationFee ? toNumber(plan.registrationFeeBdt) : 0;
  const totalPayable = Math.max(0, packageFee + regFee - input.discountBdt);
  const endDate = addDays(input.startDate, plan.durationDays);
  const graceEndDate = addDays(endDate, graceDays);

  const status: MembershipStatus = input.activateImmediately ? "ACTIVE" : "PENDING";

  const created = await db.transaction(async (tx) => {
    const membership = await tx.orm.public.Membership.create({
      tenantId,
      memberId: member.id,
      planId: plan.id,
      status,
      paymentStatus: totalPayable === 0 ? "PAID" : "UNPAID",
      startDate: input.startDate,
      endDate,
      graceEndDate,
      packageFeeBdt: toDecimal(packageFee),
      registrationFeeBdt: toDecimal(regFee),
      discountBdt: toDecimal(input.discountBdt),
      totalPayableBdt: toDecimal(totalPayable),
      paidAmountBdt: toDecimal(0),
      dueAmountBdt: toDecimal(totalPayable),
      notes: input.notes ?? null,
    });

    if (status === "ACTIVE") {
      await tx.orm.public.Member.where({ id: member.id }).updateFirst({ status: "ACTIVE" });
    }

    return membership;
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBERSHIP_CREATED",
    entityType: "Membership",
    entityId: created.id,
    metadata: { memberId: member.id, planId: plan.id, status },
    ipAddress,
  });

  return created;
}

export async function renewMembership(
  tenantId: string,
  actorId: string,
  membershipId: string,
  input: {
    planId?: string;
    startDate?: Date;
    discountBdt: number;
    initialPaymentBdt?: number;
    paymentMethod?: PaymentMethod;
    transactionRef?: string;
    senderMobile?: string;
    verifyPaymentImmediately?: boolean;
    activateImmediately: boolean;
    notes?: string;
  },
  ipAddress?: string | null
) {
  const previous = await db.orm.public.Membership.where({ id: membershipId, tenantId }).first();
  if (!previous) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership not found");
  }

  const now = new Date();
  const startDate = input.startDate ?? (previous.endDate > now ? previous.endDate : now);

  // Prevent duplicate renewals for the same or overlapping future start date
  const existingFuture = await db.orm.public.Membership.where({
    tenantId,
    memberId: previous.memberId,
  }).all();
  const hasDuplicateRenewal = existingFuture.some(
    (m) =>
      m.id !== previous.id &&
      (m.status === "ACTIVE" || m.status === "PENDING") &&
      m.startDate.getTime() >= startDate.getTime() - 60_000 &&
      m.notes?.includes(`Renewal of ${previous.id}`)
  );
  if (hasDuplicateRenewal) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      "A renewal membership for this period already exists"
    );
  }

  const planId = input.planId ?? previous.planId;
  const plan = await db.orm.public.MembershipPlan.where({ id: planId, tenantId }).first();
  if (!plan || !plan.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership plan not found or inactive");
  }

  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const graceDays = settings?.gracePeriodDays ?? 3;

  const packageFee = toNumber(plan.priceBdt);
  const totalPayable = Math.max(0, packageFee - input.discountBdt);
  const endDate = addDays(startDate, plan.durationDays);
  const graceEndDate = addDays(endDate, graceDays);

  const initialPay = input.initialPaymentBdt ?? 0;
  const payMethod = input.paymentMethod ?? "CASH";
  const isMfs = payMethod === "BKASH" || payMethod === "NAGAD" || payMethod === "ROCKET";
  const isVerified =
    initialPay > 0 && (!isMfs || (input.verifyPaymentImmediately ?? false));
  const verifiedPaid = isVerified ? Math.min(totalPayable, initialPay) : 0;
  const dueAmount = Math.max(0, totalPayable - verifiedPaid);

  const paymentStatus: PaymentStatus =
    totalPayable === 0 || dueAmount === 0
      ? "PAID"
      : verifiedPaid > 0
        ? "PARTIALLY_PAID"
        : "UNPAID";

  const status: MembershipStatus = input.activateImmediately ? "ACTIVE" : "PENDING";

  const renewed = await db.transaction(async (tx) => {
    const created = await tx.orm.public.Membership.create({
      tenantId,
      memberId: previous.memberId,
      planId: plan.id,
      status,
      paymentStatus,
      startDate,
      endDate,
      graceEndDate,
      packageFeeBdt: toDecimal(packageFee),
      registrationFeeBdt: toDecimal(0),
      discountBdt: toDecimal(input.discountBdt),
      totalPayableBdt: toDecimal(totalPayable),
      paidAmountBdt: toDecimal(verifiedPaid),
      dueAmountBdt: toDecimal(dueAmount),
      notes: input.notes ?? `Renewal of ${previous.id}`,
    });

    if (status === "ACTIVE") {
      await tx.orm.public.Member.where({ id: previous.memberId }).updateFirst({
        status: "ACTIVE",
      });
    }

    if (initialPay > 0) {
      const senderMobile = input.senderMobile ? normalizeBDPhone(input.senderMobile) : null;
      await tx.orm.public.Payment.create({
        tenantId,
        memberId: previous.memberId,
        membershipId: created.id,
        purpose: "MEMBERSHIP",
        method: payMethod,
        amountBdt: toDecimal(initialPay),
        refundedAmountBdt: toDecimal(0),
        transactionRef: input.transactionRef ?? null,
        senderMobile,
        verificationStatus: isVerified ? "VERIFIED" : "PENDING_VERIFICATION",
        verifiedById: isVerified ? actorId : null,
        verifiedAt: isVerified ? now : null,
        receiptNumber: `RCP-${now.getUTCFullYear()}-${String(Date.now()).slice(-6)}`,
        notes: input.notes ?? `Renewal payment for ${created.id}`,
      });
    }

    return created;
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBERSHIP_RENEWED",
    entityType: "Membership",
    entityId: renewed.id,
    metadata: { previousMembershipId: previous.id, planId: plan.id, status },
    ipAddress,
  });

  return renewed;
}

export async function transitionMembershipStatus(
  tenantId: string,
  actorId: string,
  membershipId: string,
  action: "ACTIVATE" | "FREEZE" | "UNFREEZE" | "SUSPEND",
  options?: { frozenUntil?: Date; notes?: string },
  ipAddress?: string | null
) {
  const membership = await db.orm.public.Membership.where({ id: membershipId, tenantId }).first();
  if (!membership) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership not found");
  }

  const now = new Date();
  let nextStatus: MembershipStatus = membership.status;
  let frozenAt = membership.frozenAt;
  let frozenUntil = membership.frozenUntil;
  let suspendedAt = membership.suspendedAt;
  let endDate = membership.endDate;
  let graceEndDate = membership.graceEndDate;

  if (action === "ACTIVATE") {
    nextStatus = "ACTIVE";
    suspendedAt = null;
  } else if (action === "FREEZE") {
    if (membership.status !== "ACTIVE") {
      throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Only active memberships can be frozen");
    }
    nextStatus = "FROZEN";
    frozenAt = now;
    frozenUntil = options?.frozenUntil ?? null;
  } else if (action === "UNFREEZE") {
    if (membership.status !== "FROZEN") {
      throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Membership is not frozen");
    }
    // Extend endDate & graceEndDate by whole days frozen
    if (membership.frozenAt) {
      const frozenDays = Math.max(
        0,
        Math.floor((now.getTime() - membership.frozenAt.getTime()) / 86_400_000)
      );
      if (frozenDays > 0) {
        endDate = addDays(membership.endDate, frozenDays);
        if (membership.graceEndDate) {
          graceEndDate = addDays(membership.graceEndDate, frozenDays);
        }
      }
    }
    nextStatus = "ACTIVE";
    frozenAt = null;
    frozenUntil = null;
  } else if (action === "SUSPEND") {
    nextStatus = "SUSPENDED";
    suspendedAt = now;
  }

  const updated = await db.transaction(async (tx) => {
    const m = await tx.orm.public.Membership.where({ id: membershipId }).updateFirst({
      status: nextStatus,
      frozenAt,
      frozenUntil,
      suspendedAt,
      endDate,
      graceEndDate,
      ...(options?.notes ? { notes: options.notes } : {}),
    });

    await tx.orm.public.Member.where({ id: membership.memberId }).updateFirst({
      status: nextStatus,
    });

    return m;
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: `MEMBERSHIP_${action}`,
    entityType: "Membership",
    entityId: membershipId,
    ipAddress,
  });

  return updated;
}

/**
 * Shared eligibility check used by the Attendance module.
 */
export async function getMemberAttendanceEligibility(tenantId: string, memberId: string) {
  const member = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
  if (!member || member.deletedAt !== null) {
    return { eligible: false as const, reason: "Member not found", membershipId: null };
  }

  if (member.approvalStatus !== "APPROVED") {
    return {
      eligible: false as const,
      reason: "Member registration is not approved",
      membershipId: null,
    };
  }

  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const allowDueCheckIn = settings?.allowDueCheckIn ?? false;

  const memberships = await db.orm.public.Membership.where({ tenantId, memberId }).all();
  const now = new Date();
  const active = memberships
    .filter((m) => m.status === "ACTIVE")
    .sort((a, b) => b.endDate.getTime() - a.endDate.getTime())[0];

  if (!active) {
    return {
      eligible: false as const,
      reason: `Membership is ${member.status.toLowerCase()}`,
      membershipId: null,
    };
  }

  const effectiveEnd = active.graceEndDate ?? active.endDate;
  if (effectiveEnd < now) {
    return {
      eligible: false as const,
      reason: "Membership has expired",
      membershipId: active.id,
    };
  }

  if (!allowDueCheckIn && toNumber(active.dueAmountBdt) > 0) {
    return {
      eligible: false as const,
      reason: "Membership has unpaid dues",
      membershipId: active.id,
    };
  }

  return {
    eligible: true as const,
    reason: null,
    membershipId: active.id,
  };
}
