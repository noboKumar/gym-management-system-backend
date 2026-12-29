import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type {
  PaymentMethod,
  PaymentPurpose,
  PaymentStatus,
  PaymentVerificationStatus,
  UserRole,
} from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { generateOpaqueToken } from "../../common/utils/crypto.js";
import { toDecimal, toNumber } from "../../common/utils/money.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { db } from "../../config/database.js";

function computePaymentStatus(totalPayable: number, paid: number): PaymentStatus {
  if (paid <= 0) return "UNPAID";
  if (paid >= totalPayable) return "PAID";
  return "PARTIALLY_PAID";
}

async function recalculateLinkedBalances(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  tenantId: string,
  membershipId: string | null,
  ptEnrollmentId: string | null
): Promise<void> {
  if (membershipId) {
    const membership = await tx.orm.public.Membership.where({
      id: membershipId,
      tenantId,
    }).first();
    if (membership) {
      const payments = await tx.orm.public.Payment.where({
        tenantId,
        membershipId,
        verificationStatus: "VERIFIED",
      }).all();
      const paid = payments.reduce(
        (sum, p) => sum + Math.max(0, toNumber(p.amountBdt) - toNumber(p.refundedAmountBdt)),
        0
      );
      const total = toNumber(membership.totalPayableBdt);
      const due = Math.max(0, total - paid);
      await tx.orm.public.Membership.where({ id: membership.id }).updateFirst({
        paidAmountBdt: toDecimal(paid),
        dueAmountBdt: toDecimal(due),
        paymentStatus: computePaymentStatus(total, paid),
      });
    }
  }

  if (ptEnrollmentId) {
    const enrollment = await tx.orm.public.PtEnrollment.where({
      id: ptEnrollmentId,
      tenantId,
    }).first();
    if (enrollment) {
      const payments = await tx.orm.public.Payment.where({
        tenantId,
        ptEnrollmentId,
        verificationStatus: "VERIFIED",
      }).all();
      const paid = payments.reduce(
        (sum, p) => sum + Math.max(0, toNumber(p.amountBdt) - toNumber(p.refundedAmountBdt)),
        0
      );
      const total = toNumber(enrollment.totalFeeBdt);
      const due = Math.max(0, total - paid);
      const paymentStatus = computePaymentStatus(total, paid);
      const nextStatus =
        paid > 0 && enrollment.status === "PENDING_PAYMENT"
          ? enrollment.trainerId
            ? "ACTIVE"
            : "PENDING_ASSIGNMENT"
          : enrollment.status;

      await tx.orm.public.PtEnrollment.where({ id: enrollment.id }).updateFirst({
        paidAmountBdt: toDecimal(paid),
        dueAmountBdt: toDecimal(due),
        paymentStatus,
        status: nextStatus,
      });
    }
  }
}

export async function listPayments(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  params: PaginationParams & {
    method?: PaymentMethod;
    purpose?: PaymentPurpose;
    verificationStatus?: PaymentVerificationStatus;
    memberId?: string;
    dateFrom?: string;
    dateTo?: string;
  }
) {
  let scopedMemberId = params.memberId;
  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own) return { items: [], meta: buildPaginationMeta(params.page, params.limit, 0) };
    scopedMemberId = own.id;
  }

  const [all, memberships, plans] = await Promise.all([
    db.orm.public.Payment.where({ tenantId }).include("member").all(),
    db.orm.public.Membership.where({ tenantId }).all(),
    db.orm.public.MembershipPlan.where({ tenantId }).all(),
  ]);

  const planNameById = new Map(plans.map((pl) => [pl.id, pl.name]));
  const membershipPlanById = new Map(
    memberships.map((ms) => [ms.id, planNameById.get(ms.planId) ?? "Membership"])
  );

  const fromMs = params.dateFrom ? new Date(params.dateFrom).getTime() : null;
  const toMs = params.dateTo
    ? new Date(params.dateTo).getTime() + 86_400_000 - 1
    : null;

  const filtered = all.filter((p) => {
    if (scopedMemberId && p.memberId !== scopedMemberId) return false;
    if (params.method && p.method !== params.method) return false;
    if (params.purpose && p.purpose !== params.purpose) return false;
    if (params.verificationStatus && p.verificationStatus !== params.verificationStatus) {
      return false;
    }
    if (fromMs !== null && Number.isFinite(fromMs) && p.paidAt.getTime() < fromMs) {
      return false;
    }
    if (toMs !== null && Number.isFinite(toMs) && p.paidAt.getTime() > toMs) {
      return false;
    }
    if (params.search) {
      const q = params.search.toLowerCase();
      const match =
        p.receiptNumber.toLowerCase().includes(q) ||
        (p.transactionRef?.toLowerCase().includes(q) ?? false) ||
        (p.member?.fullName.toLowerCase().includes(q) ?? false) ||
        (p.member?.phone.toLowerCase().includes(q) ?? false) ||
        (p.member?.memberCode.toLowerCase().includes(q) ?? false);
      if (!match) return false;
    }
    return true;
  });

  filtered.sort((a, b) =>
    params.sortOrder === "asc"
      ? a.paidAt.getTime() - b.paidAt.getTime()
      : b.paidAt.getTime() - a.paidAt.getTime()
  );

  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  const items = filtered.slice(start, start + params.limit).map((p) => ({
    ...p,
    receiptNo: p.receiptNumber,
    planName: p.membershipId ? membershipPlanById.get(p.membershipId) ?? null : null,
  }));

  return {
    items,
    meta: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function createPayment(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  input: {
    memberId?: string;
    membershipId?: string;
    ptEnrollmentId?: string;
    purpose: PaymentPurpose;
    method: PaymentMethod;
    amountBdt: number;
    transactionRef?: string;
    senderMobile?: string;
    verifyImmediately: boolean;
    notes?: string;
  },
  ipAddress?: string | null
) {
  let memberId = input.memberId ?? null;
  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own) throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
    memberId = own.id;
  }

  if (input.transactionRef) {
    const existing = await db.orm.public.Payment.where({
      tenantId,
      method: input.method,
      transactionRef: input.transactionRef,
    }).first();
    if (existing && existing.verificationStatus !== "REJECTED") {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        "A payment with this transaction reference already exists"
      );
    }
  }

  const isAdminVerified = actor.role === "ADMIN" && input.verifyImmediately;
  const verificationStatus: PaymentVerificationStatus = isAdminVerified
    ? "VERIFIED"
    : "PENDING_VERIFICATION";

  const senderMobile = input.senderMobile ? normalizeBDPhone(input.senderMobile) : null;
  const receiptNumber = `RCP-${Date.now().toString().slice(-6)}-${generateOpaqueToken(3).toUpperCase()}`;

  const created = await db.transaction(async (tx) => {
    const payment = await tx.orm.public.Payment.create({
      tenantId,
      memberId,
      membershipId: input.membershipId ?? null,
      ptEnrollmentId: input.ptEnrollmentId ?? null,
      purpose: input.purpose,
      method: input.method,
      amountBdt: toDecimal(input.amountBdt),
      refundedAmountBdt: toDecimal(0),
      transactionRef: input.transactionRef ?? null,
      senderMobile,
      verificationStatus,
      verifiedById: isAdminVerified ? actor.userId : null,
      verifiedAt: isAdminVerified ? new Date() : null,
      receiptNumber,
      notes: input.notes ?? null,
    });

    if (isAdminVerified) {
      await recalculateLinkedBalances(
        tx,
        tenantId,
        payment.membershipId,
        payment.ptEnrollmentId
      );
    }

    return payment;
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "PAYMENT_CREATED",
    entityType: "Payment",
    entityId: created.id,
    metadata: {
      purpose: input.purpose,
      method: input.method,
      amountBdt: input.amountBdt,
      verificationStatus,
    },
    ipAddress,
  });

  return created;
}

export async function verifyPayment(
  tenantId: string,
  actorId: string,
  paymentId: string,
  input: { decision: "VERIFIED" | "REJECTED"; notes?: string },
  ipAddress?: string | null
) {
  const payment = await db.orm.public.Payment.where({ id: paymentId, tenantId }).first();
  if (!payment) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Payment not found");
  }
  if (payment.verificationStatus !== "PENDING_VERIFICATION") {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Payment has already been processed");
  }

  const updated = await db.transaction(async (tx) => {
    const p = await tx.orm.public.Payment.where({ id: paymentId }).updateFirst({
      verificationStatus: input.decision,
      verifiedById: actorId,
      verifiedAt: new Date(),
      ...(input.notes ? { notes: input.notes } : {}),
    });

    if (input.decision === "VERIFIED") {
      await recalculateLinkedBalances(
        tx,
        tenantId,
        payment.membershipId,
        payment.ptEnrollmentId
      );
    }

    return p!;
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: `PAYMENT_${input.decision}`,
    entityType: "Payment",
    entityId: paymentId,
    ipAddress,
  });

  return updated;
}

export async function refundPayment(
  tenantId: string,
  actorId: string,
  paymentId: string,
  input: { amountBdt: number; notes?: string },
  ipAddress?: string | null
) {
  const payment = await db.orm.public.Payment.where({ id: paymentId, tenantId }).first();
  if (!payment) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Payment not found");
  }
  if (payment.verificationStatus !== "VERIFIED") {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Only verified payments can be refunded");
  }

  const totalAmount = toNumber(payment.amountBdt);
  const alreadyRefunded = toNumber(payment.refundedAmountBdt);
  const nextRefunded = alreadyRefunded + input.amountBdt;

  if (nextRefunded > totalAmount) {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Refund amount exceeds original payment");
  }

  const updated = await db.transaction(async (tx) => {
    const p = await tx.orm.public.Payment.where({ id: paymentId }).updateFirst({
      refundedAmountBdt: toDecimal(nextRefunded),
      verificationStatus: nextRefunded >= totalAmount ? "REFUNDED" : "VERIFIED",
      ...(input.notes ? { notes: input.notes } : {}),
    });

    await recalculateLinkedBalances(tx, tenantId, payment.membershipId, payment.ptEnrollmentId);
    return p!;
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "PAYMENT_REFUNDED",
    entityType: "Payment",
    entityId: paymentId,
    metadata: { refundAmountBdt: input.amountBdt },
    ipAddress,
  });

  return updated;
}
