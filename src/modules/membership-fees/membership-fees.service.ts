import crypto from "node:crypto";
import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type {
  MembershipStatus,
  PaymentMethod,
  PaymentStatus,
} from "../../common/types/domain.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { buildPaginationMeta } from "../../common/utils/pagination.js";
import { pgPool } from "../../config/database.js";

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function toPaisa(val: number | string | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function fromPaisa(paisa: number): number {
  return Math.round(paisa) / 100;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

function getDhakaYearAndMonth(date: Date = new Date()): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "numeric",
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? date.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value ?? date.getUTCMonth() + 1);
  return { year, month };
}

function getDhakaDateParts(date: Date): { year: number; month: number } {
  return getDhakaYearAndMonth(date);
}

interface RawMemberRow {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  photoUrl: string | null;
  status: MembershipStatus;
  createdAt: Date;
}

interface RawMembershipRow {
  id: string;
  memberId: string;
  planId: string;
  planName: string;
  durationType: string;
  durationDays: number;
  status: MembershipStatus;
  paymentStatus: PaymentStatus;
  startDate: Date;
  endDate: Date;
  graceEndDate: Date | null;
  frozenAt: Date | null;
  frozenUntil: Date | null;
  frozenById: string | null;
  freezeReason: string | null;
  autoFrozenAt: Date | null;
  unfrozenAt: Date | null;
  unfrozenById: string | null;
  packageFeeBdt: string;
  registrationFeeBdt: string;
  discountBdt: string;
  totalPayableBdt: string;
  paidAmountBdt: string;
  dueAmountBdt: string;
  notes: string | null;
  createdAt: Date;
}

interface RawPaymentRow {
  id: string;
  memberId: string;
  membershipId: string | null;
  purpose: string;
  method: PaymentMethod;
  amountBdt: string;
  refundedAmountBdt: string;
  transactionRef: string | null;
  senderMobile: string | null;
  verificationStatus: string;
  receiptNumber: string;
  paidAt: Date;
  notes: string | null;
}

export interface MonthlyTransactionDto {
  id: string;
  receiptNumber: string;
  amountBdt: number;
  method: PaymentMethod;
  purpose: string;
  verificationStatus: string;
  transactionRef: string | null;
  paidAt: string;
  notes: string | null;
}

export interface MonthlyFeeSlotDto {
  month: number;
  label: string;
  status: "PAID" | "PARTIAL" | "DUE" | "NA";
  expectedBdt: number;
  paidBdt: number;
  dueBdt: number;
  invoiceNumbers: string[];
  transactions: MonthlyTransactionDto[];
}

function buildMonthlyHistoryForMember(
  year: number,
  memberships: RawMembershipRow[],
  payments: RawPaymentRow[]
): MonthlyFeeSlotDto[] {
  const slots: MonthlyFeeSlotDto[] = MONTH_LABELS.map((label, idx) => ({
    month: idx + 1,
    label,
    status: "NA",
    expectedBdt: 0,
    paidBdt: 0,
    dueBdt: 0,
    invoiceNumbers: [],
    transactions: [],
  }));

  const expectedPaisaByMonth = new Array<number>(12).fill(0);
  const duePaisaByMonth = new Array<number>(12).fill(0);
  const hasScheduleByMonth = new Array<boolean>(12).fill(false);

  // Map each membership's billing period accurately without inventing fake monthly dues
  for (const ms of memberships) {
    const start = getDhakaDateParts(ms.startDate);
    if (start.year === year && start.month >= 1 && start.month <= 12) {
      const mIdx = start.month - 1;
      hasScheduleByMonth[mIdx] = true;
      expectedPaisaByMonth[mIdx] += toPaisa(ms.totalPayableBdt);
      duePaisaByMonth[mIdx] += toPaisa(ms.dueAmountBdt);
    }
  }

  // Group all verified / non-rejected membership-related payments by their actual paidAt month in `year`
  const paidPaisaByMonth = new Array<number>(12).fill(0);
  for (const p of payments) {
    if (p.verificationStatus === "REJECTED" || p.verificationStatus === "REFUNDED") {
      continue;
    }
    const paidParts = getDhakaDateParts(p.paidAt);
    if (paidParts.year !== year || paidParts.month < 1 || paidParts.month > 12) {
      continue;
    }
    const mIdx = paidParts.month - 1;
    const netPaisa = Math.max(0, toPaisa(p.amountBdt) - toPaisa(p.refundedAmountBdt));
    paidPaisaByMonth[mIdx] += netPaisa;
    slots[mIdx].invoiceNumbers.push(p.receiptNumber);
    slots[mIdx].transactions.push({
      id: p.id,
      receiptNumber: p.receiptNumber,
      amountBdt: fromPaisa(netPaisa),
      method: p.method,
      purpose: p.purpose,
      verificationStatus: p.verificationStatus,
      transactionRef: p.transactionRef,
      paidAt: p.paidAt.toISOString(),
      notes: p.notes,
    });
  }

  for (let i = 0; i < 12; i += 1) {
    const expected = expectedPaisaByMonth[i];
    const paid = paidPaisaByMonth[i];
    const due = duePaisaByMonth[i];

    slots[i].expectedBdt = fromPaisa(expected);
    slots[i].paidBdt = fromPaisa(paid);
    slots[i].dueBdt = fromPaisa(due);

    if (paid > 0 && due === 0) {
      slots[i].status = "PAID";
    } else if (paid > 0 && due > 0) {
      slots[i].status = "PARTIAL";
    } else if (hasScheduleByMonth[i] && due > 0) {
      slots[i].status = "DUE";
    } else if (hasScheduleByMonth[i] && expected === 0) {
      slots[i].status = "PAID";
    } else {
      slots[i].status = "NA";
    }
  }

  return slots;
}

export async function listMembershipFees(
  tenantId: string,
  query: {
    year?: number;
    search?: string;
    membershipStatus?: string;
    monthlyPaymentStatus?: string;
    sort?: "newest" | "oldest" | "name";
    page: number;
    limit: number;
  }
) {
  const { year: currentYear, month: currentMonth } = getDhakaYearAndMonth();
  const targetYear = query.year ?? currentYear;

  const [membersRes, membershipsRes, paymentsRes] = await Promise.all([
    pgPool.query<RawMemberRow>(
      `
      SELECT "id", "memberCode", "fullName", "phone", "email", "photoUrl", "status", "createdAt"
      FROM "public"."members"
      WHERE "tenantId" = $1
        AND "approvalStatus" = 'APPROVED'
        AND "deletedAt" IS NULL
      `,
      [tenantId]
    ),
    pgPool.query<RawMembershipRow>(
      `
      SELECT
        ms."id", ms."memberId", ms."planId",
        mp."name" AS "planName", mp."durationType", mp."durationDays",
        ms."status", ms."paymentStatus", ms."startDate", ms."endDate", ms."graceEndDate",
        ms."frozenAt", ms."frozenUntil", ms."frozenById", ms."freezeReason",
        ms."autoFrozenAt", ms."unfrozenAt", ms."unfrozenById",
        ms."packageFeeBdt"::text, ms."registrationFeeBdt"::text, ms."discountBdt"::text,
        ms."totalPayableBdt"::text, ms."paidAmountBdt"::text, ms."dueAmountBdt"::text,
        ms."notes", ms."createdAt"
      FROM "public"."memberships" ms
      INNER JOIN "public"."membership_plans" mp ON mp."id" = ms."planId"
      WHERE ms."tenantId" = $1
      ORDER BY ms."startDate" DESC, ms."createdAt" DESC
      `,
      [tenantId]
    ),
    pgPool.query<RawPaymentRow>(
      `
      SELECT
        "id", "memberId", "membershipId", "purpose", "method",
        "amountBdt"::text, "refundedAmountBdt"::text,
        "transactionRef", "senderMobile", "verificationStatus",
        "receiptNumber", "paidAt", "notes"
      FROM "public"."payments"
      WHERE "tenantId" = $1
        AND "memberId" IS NOT NULL
        AND "purpose" IN ('MEMBERSHIP', 'REGISTRATION')
      ORDER BY "paidAt" DESC
      `,
      [tenantId]
    ),
  ]);

  const membershipsByMember = new Map<string, RawMembershipRow[]>();
  for (const ms of membershipsRes.rows) {
    const arr = membershipsByMember.get(ms.memberId) ?? [];
    arr.push(ms);
    membershipsByMember.set(ms.memberId, arr);
  }

  const paymentsByMember = new Map<string, RawPaymentRow[]>();
  for (const p of paymentsRes.rows) {
    const arr = paymentsByMember.get(p.memberId) ?? [];
    arr.push(p);
    paymentsByMember.set(p.memberId, arr);
  }

  const now = new Date();
  let paidThisMonthCount = 0;
  let paidThisMonthPaisa = 0;
  let dueThisMonthCount = 0;
  let dueThisMonthPaisa = 0;
  let overdueMembersCount = 0;
  let frozenMembersCount = 0;

  const enriched = membersRes.rows.map((member) => {
    const msList = membershipsByMember.get(member.id) ?? [];
    const payList = paymentsByMember.get(member.id) ?? [];
    const current = msList[0] ?? null;

    // Effective status: if ACTIVE and endDate passed, reflect EXPIRED accurately
    let effectiveStatus: MembershipStatus = current?.status ?? member.status;
    if (effectiveStatus === "ACTIVE" && current && current.endDate < now) {
      effectiveStatus = "EXPIRED";
    }

    const totalOutstandingDuePaisa = msList.reduce(
      (sum, m) => sum + toPaisa(m.dueAmountBdt),
      0
    );

    const months = buildMonthlyHistoryForMember(targetYear, msList, payList);
    const currentMonthSlot = months[currentMonth - 1];

    // Summary counters across all approved members
    if (currentMonthSlot && currentMonthSlot.paidBdt > 0) {
      paidThisMonthCount += 1;
      paidThisMonthPaisa += toPaisa(currentMonthSlot.paidBdt);
    }
    if (totalOutstandingDuePaisa > 0) {
      dueThisMonthCount += 1;
      dueThisMonthPaisa += totalOutstandingDuePaisa;
    }
    if (effectiveStatus === "EXPIRED" || (totalOutstandingDuePaisa > 0 && current && current.endDate < now)) {
      overdueMembersCount += 1;
    }
    if (effectiveStatus === "FROZEN") {
      frozenMembersCount += 1;
    }

    return {
      member: {
        id: member.id,
        memberCode: member.memberCode,
        fullName: member.fullName,
        phone: member.phone,
        email: member.email,
        photoUrl: member.photoUrl,
        status: effectiveStatus,
        createdAt: member.createdAt.toISOString(),
      },
      currentMembership: current
        ? {
            id: current.id,
            planId: current.planId,
            planName: current.planName,
            durationType: current.durationType,
            durationDays: current.durationDays,
            status: effectiveStatus,
            paymentStatus: current.paymentStatus,
            startDate: current.startDate.toISOString(),
            endDate: current.endDate.toISOString(),
            graceEndDate: current.graceEndDate?.toISOString() ?? null,
            frozenAt: current.frozenAt?.toISOString() ?? null,
            autoFrozenAt: current.autoFrozenAt?.toISOString() ?? null,
            freezeReason: current.freezeReason,
            packageFeeBdt: fromPaisa(toPaisa(current.packageFeeBdt)),
            registrationFeeBdt: fromPaisa(toPaisa(current.registrationFeeBdt)),
            discountBdt: fromPaisa(toPaisa(current.discountBdt)),
            totalPayableBdt: fromPaisa(toPaisa(current.totalPayableBdt)),
            paidAmountBdt: fromPaisa(toPaisa(current.paidAmountBdt)),
            dueAmountBdt: fromPaisa(toPaisa(current.dueAmountBdt)),
          }
        : null,
      previousOutstandingDueBdt: fromPaisa(totalOutstandingDuePaisa),
      months,
    };
  });

  // Filtering
  const filtered = enriched.filter((row) => {
    if (query.search) {
      const q = query.search.toLowerCase();
      const match =
        row.member.fullName.toLowerCase().includes(q) ||
        row.member.phone.toLowerCase().includes(q) ||
        row.member.memberCode.toLowerCase().includes(q);
      if (!match) return false;
    }

    if (query.membershipStatus && query.membershipStatus !== "ALL") {
      if (row.member.status !== query.membershipStatus) return false;
    }

    if (query.monthlyPaymentStatus && query.monthlyPaymentStatus !== "ALL") {
      const slot = row.months[currentMonth - 1];
      if (query.monthlyPaymentStatus === "PAID") {
        if (!slot || slot.status !== "PAID") return false;
      } else if (query.monthlyPaymentStatus === "PARTIAL") {
        if (!slot || slot.status !== "PARTIAL") return false;
      } else if (query.monthlyPaymentStatus === "DUE") {
        if (row.previousOutstandingDueBdt <= 0 && slot?.status !== "DUE") return false;
      } else if (query.monthlyPaymentStatus === "OVERDUE") {
        if (row.member.status !== "EXPIRED" || row.previousOutstandingDueBdt <= 0) {
          return false;
        }
      }
    }

    return true;
  });

  // Sorting (default: newest registered members first)
  filtered.sort((a, b) => {
    if (query.sort === "name") {
      return a.member.fullName.localeCompare(b.member.fullName);
    }
    const ta = new Date(a.member.createdAt).getTime();
    const tb = new Date(b.member.createdAt).getTime();
    return query.sort === "oldest" ? ta - tb : tb - ta;
  });

  const total = filtered.length;
  const startIdx = (query.page - 1) * query.limit;
  const paginatedItems = filtered.slice(startIdx, startIdx + query.limit);

  return {
    summary: {
      totalMembers: membersRes.rows.length,
      paidThisMonthCount,
      paidThisMonthBdt: fromPaisa(paidThisMonthPaisa),
      dueThisMonthCount,
      dueThisMonthBdt: fromPaisa(dueThisMonthPaisa),
      overdueMembersCount,
      frozenMembersCount,
      currentMonth,
      year: targetYear,
    },
    items: paginatedItems,
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getMemberFeeDetail(
  tenantId: string,
  memberId: string,
  year?: number
) {
  const { year: currentYear } = getDhakaYearAndMonth();
  const targetYear = year ?? currentYear;

  const [memberRes, settingsRes, membershipsRes, paymentsRes] = await Promise.all([
    pgPool.query<RawMemberRow>(
      `
      SELECT "id", "memberCode", "fullName", "phone", "email", "photoUrl", "status", "createdAt"
      FROM "public"."members"
      WHERE "id" = $1 AND "tenantId" = $2 AND "deletedAt" IS NULL
      `,
      [memberId, tenantId]
    ),
    pgPool.query<{
      gymName: string;
      tagline: string | null;
      logoUrl: string | null;
      address: string | null;
      phone: string | null;
      email: string | null;
      receiptFooter: string | null;
    }>(
      `
      SELECT "gymName", "tagline", "logoUrl", "address", "phone", "email", "receiptFooter"
      FROM "public"."gym_settings"
      WHERE "tenantId" = $1
      LIMIT 1
      `,
      [tenantId]
    ),
    pgPool.query<RawMembershipRow>(
      `
      SELECT
        ms."id", ms."memberId", ms."planId",
        mp."name" AS "planName", mp."durationType", mp."durationDays",
        ms."status", ms."paymentStatus", ms."startDate", ms."endDate", ms."graceEndDate",
        ms."frozenAt", ms."frozenUntil", ms."frozenById", ms."freezeReason",
        ms."autoFrozenAt", ms."unfrozenAt", ms."unfrozenById",
        ms."packageFeeBdt"::text, ms."registrationFeeBdt"::text, ms."discountBdt"::text,
        ms."totalPayableBdt"::text, ms."paidAmountBdt"::text, ms."dueAmountBdt"::text,
        ms."notes", ms."createdAt"
      FROM "public"."memberships" ms
      INNER JOIN "public"."membership_plans" mp ON mp."id" = ms."planId"
      WHERE ms."memberId" = $1 AND ms."tenantId" = $2
      ORDER BY ms."startDate" DESC, ms."createdAt" DESC
      `,
      [memberId, tenantId]
    ),
    pgPool.query<RawPaymentRow>(
      `
      SELECT
        "id", "memberId", "membershipId", "purpose", "method",
        "amountBdt"::text, "refundedAmountBdt"::text,
        "transactionRef", "senderMobile", "verificationStatus",
        "receiptNumber", "paidAt", "notes"
      FROM "public"."payments"
      WHERE "memberId" = $1 AND "tenantId" = $2
      ORDER BY "paidAt" DESC
      `,
      [memberId, tenantId]
    ),
  ]);

  const member = memberRes.rows[0];
  if (!member) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  const memberships = membershipsRes.rows;
  const payments = paymentsRes.rows;
  const membershipPayments = payments.filter(
    (p) => p.purpose === "MEMBERSHIP" || p.purpose === "REGISTRATION"
  );

  const totalChargesPaisa = memberships.reduce(
    (sum, m) => sum + toPaisa(m.packageFeeBdt) + toPaisa(m.registrationFeeBdt),
    0
  );
  const totalDiscountsPaisa = memberships.reduce(
    (sum, m) => sum + toPaisa(m.discountBdt),
    0
  );
  const totalPaidPaisa = membershipPayments
    .filter((p) => p.verificationStatus === "VERIFIED")
    .reduce(
      (sum, p) => sum + Math.max(0, toPaisa(p.amountBdt) - toPaisa(p.refundedAmountBdt)),
      0
    );
  const outstandingDuesPaisa = memberships.reduce(
    (sum, m) => sum + toPaisa(m.dueAmountBdt),
    0
  );

  const planByMembershipId = new Map<string, string>();
  for (const m of memberships) {
    planByMembershipId.set(m.id, m.planName);
  }

  return {
    member: {
      id: member.id,
      memberCode: member.memberCode,
      fullName: member.fullName,
      phone: member.phone,
      email: member.email,
      photoUrl: member.photoUrl,
      status: member.status,
      createdAt: member.createdAt.toISOString(),
    },
    gym: settingsRes.rows[0] ?? null,
    financialSummary: {
      totalPackageChargesBdt: fromPaisa(totalChargesPaisa),
      totalPaidBdt: fromPaisa(totalPaidPaisa),
      outstandingDuesBdt: fromPaisa(outstandingDuesPaisa),
      totalDiscountsBdt: fromPaisa(totalDiscountsPaisa),
      lastPaymentDate: payments[0]?.paidAt.toISOString() ?? null,
    },
    monthlyHistory: buildMonthlyHistoryForMember(
      targetYear,
      memberships,
      membershipPayments
    ),
    memberships: memberships.map((m) => ({
      id: m.id,
      planId: m.planId,
      planName: m.planName,
      durationType: m.durationType,
      durationDays: m.durationDays,
      status: m.status,
      paymentStatus: m.paymentStatus,
      startDate: m.startDate.toISOString(),
      endDate: m.endDate.toISOString(),
      graceEndDate: m.graceEndDate?.toISOString() ?? null,
      frozenAt: m.frozenAt?.toISOString() ?? null,
      frozenUntil: m.frozenUntil?.toISOString() ?? null,
      frozenById: m.frozenById,
      freezeReason: m.freezeReason,
      autoFrozenAt: m.autoFrozenAt?.toISOString() ?? null,
      unfrozenAt: m.unfrozenAt?.toISOString() ?? null,
      unfrozenById: m.unfrozenById,
      packageFeeBdt: fromPaisa(toPaisa(m.packageFeeBdt)),
      registrationFeeBdt: fromPaisa(toPaisa(m.registrationFeeBdt)),
      discountBdt: fromPaisa(toPaisa(m.discountBdt)),
      totalPayableBdt: fromPaisa(toPaisa(m.totalPayableBdt)),
      paidAmountBdt: fromPaisa(toPaisa(m.paidAmountBdt)),
      dueAmountBdt: fromPaisa(toPaisa(m.dueAmountBdt)),
      notes: m.notes,
      createdAt: m.createdAt.toISOString(),
    })),
    payments: payments.map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      membershipId: p.membershipId,
      planName: p.membershipId ? planByMembershipId.get(p.membershipId) ?? null : null,
      purpose: p.purpose,
      method: p.method,
      amountBdt: fromPaisa(toPaisa(p.amountBdt)),
      refundedAmountBdt: fromPaisa(toPaisa(p.refundedAmountBdt)),
      transactionRef: p.transactionRef,
      senderMobile: p.senderMobile,
      verificationStatus: p.verificationStatus,
      paidAt: p.paidAt.toISOString(),
      notes: p.notes,
    })),
  };
}

export async function getInvoiceByPaymentId(tenantId: string, paymentId: string) {
  const res = await pgPool.query<{
    id: string;
    receiptNumber: string;
    amountBdt: string;
    refundedAmountBdt: string;
    method: PaymentMethod;
    purpose: string;
    transactionRef: string | null;
    senderMobile: string | null;
    verificationStatus: string;
    paidAt: Date;
    notes: string | null;
    memberId: string | null;
    memberCode: string | null;
    memberName: string | null;
    memberPhone: string | null;
    memberEmail: string | null;
    membershipId: string | null;
    planName: string | null;
    startDate: Date | null;
    endDate: Date | null;
    packageFeeBdt: string | null;
    registrationFeeBdt: string | null;
    discountBdt: string | null;
    totalPayableBdt: string | null;
    paidAmountBdt: string | null;
    dueAmountBdt: string | null;
    gymName: string | null;
    gymLogoUrl: string | null;
    gymAddress: string | null;
    gymPhone: string | null;
    gymEmail: string | null;
    receiptFooter: string | null;
  }>(
    `
    SELECT
      p."id", p."receiptNumber", p."amountBdt"::text, p."refundedAmountBdt"::text,
      p."method", p."purpose", p."transactionRef", p."senderMobile",
      p."verificationStatus", p."paidAt", p."notes",
      mem."id" AS "memberId", mem."memberCode", mem."fullName" AS "memberName",
      mem."phone" AS "memberPhone", mem."email" AS "memberEmail",
      ms."id" AS "membershipId", mp."name" AS "planName",
      ms."startDate", ms."endDate",
      ms."packageFeeBdt"::text, ms."registrationFeeBdt"::text, ms."discountBdt"::text,
      ms."totalPayableBdt"::text, ms."paidAmountBdt"::text, ms."dueAmountBdt"::text,
      gs."gymName", gs."logoUrl" AS "gymLogoUrl", gs."address" AS "gymAddress",
      gs."phone" AS "gymPhone", gs."email" AS "gymEmail", gs."receiptFooter"
    FROM "public"."payments" p
    LEFT JOIN "public"."members" mem ON mem."id" = p."memberId" AND mem."tenantId" = p."tenantId"
    LEFT JOIN "public"."memberships" ms ON ms."id" = p."membershipId" AND ms."tenantId" = p."tenantId"
    LEFT JOIN "public"."membership_plans" mp ON mp."id" = ms."planId"
    LEFT JOIN "public"."gym_settings" gs ON gs."tenantId" = p."tenantId"
    WHERE p."id" = $1 AND p."tenantId" = $2
    `,
    [paymentId, tenantId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Invoice / payment not found");
  }

  return {
    paymentId: row.id,
    invoiceNumber: row.receiptNumber,
    invoiceDate: row.paidAt.toISOString(),
    paymentMethod: row.method,
    purpose: row.purpose,
    transactionRef: row.transactionRef,
    senderMobile: row.senderMobile,
    verificationStatus: row.verificationStatus,
    notes: row.notes,
    gym: {
      name: row.gymName ?? "IRON HOUSE FITNESS",
      logoUrl: row.gymLogoUrl,
      address: row.gymAddress,
      phone: row.gymPhone,
      email: row.gymEmail,
      receiptFooter: row.receiptFooter,
    },
    member: {
      id: row.memberId,
      memberCode: row.memberCode ?? "—",
      fullName: row.memberName ?? "Walk-In / Guest",
      phone: row.memberPhone ?? "—",
      email: row.memberEmail,
    },
    membership: row.membershipId
      ? {
          id: row.membershipId,
          planName: row.planName ?? "Membership",
          startDate: row.startDate?.toISOString() ?? null,
          endDate: row.endDate?.toISOString() ?? null,
        }
      : null,
    financial: {
      packageAmountBdt: fromPaisa(toPaisa(row.packageFeeBdt)),
      registrationFeeBdt: fromPaisa(toPaisa(row.registrationFeeBdt)),
      discountBdt: fromPaisa(toPaisa(row.discountBdt)),
      totalPayableBdt: fromPaisa(
        row.totalPayableBdt ? toPaisa(row.totalPayableBdt) : toPaisa(row.amountBdt)
      ),
      amountReceivedBdt: fromPaisa(toPaisa(row.amountBdt)),
      remainingDueBdt: fromPaisa(toPaisa(row.dueAmountBdt)),
    },
  };
}

export async function renewAndReceivePayment(
  tenantId: string,
  actorId: string,
  memberId: string,
  input: {
    planId: string;
    startDate?: string;
    includeRegistrationFee: boolean;
    discountBdt: number;
    amountReceivedBdt: number;
    paymentMethod: PaymentMethod;
    transactionRef?: string;
    senderMobile?: string;
    notes?: string;
    idempotencyKey?: string;
  },
  ipAddress?: string | null
) {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    // 1. Idempotency check
    if (input.idempotencyKey) {
      const existingPayRes = await client.query<{
        id: string;
        membershipId: string | null;
      }>(
        `
        SELECT "id", "membershipId"
        FROM "public"."payments"
        WHERE "tenantId" = $1 AND "idempotencyKey" = $2
        `,
        [tenantId, input.idempotencyKey]
      );
      if (existingPayRes.rows[0]) {
        await client.query("COMMIT");
        const invoice = await getInvoiceByPaymentId(tenantId, existingPayRes.rows[0].id);
        return {
          idempotentReplay: true,
          paymentId: existingPayRes.rows[0].id,
          membershipId: existingPayRes.rows[0].membershipId,
          invoice,
        };
      }
    }

    // 2. Lock member row
    const memberRes = await client.query<RawMemberRow>(
      `
      SELECT "id", "memberCode", "fullName", "phone", "email", "photoUrl", "status", "createdAt"
      FROM "public"."members"
      WHERE "id" = $1 AND "tenantId" = $2 AND "approvalStatus" = 'APPROVED' AND "deletedAt" IS NULL
      FOR UPDATE
      `,
      [memberId, tenantId]
    );
    const member = memberRes.rows[0];
    if (!member) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Approved member not found");
    }

    // 3. Load plan & gym settings
    const [planRes, settingsRes, existingMsRes] = await Promise.all([
      client.query<{
        id: string;
        name: string;
        durationDays: number;
        priceBdt: string;
        registrationFeeBdt: string;
        isActive: boolean;
      }>(
        `
        SELECT "id", "name", "durationDays", "priceBdt"::text, "registrationFeeBdt"::text, "isActive"
        FROM "public"."membership_plans"
        WHERE "id" = $1 AND "tenantId" = $2
        `,
        [input.planId, tenantId]
      ),
      client.query<{ gracePeriodDays: number }>(
        `SELECT "gracePeriodDays" FROM "public"."gym_settings" WHERE "tenantId" = $1 LIMIT 1`,
        [tenantId]
      ),
      client.query<{
        id: string;
        endDate: Date;
        totalPayableBdt: string;
        paidAmountBdt: string;
        dueAmountBdt: string;
        status: MembershipStatus;
      }>(
        `
        SELECT "id", "endDate", "totalPayableBdt"::text, "paidAmountBdt"::text, "dueAmountBdt"::text, "status"
        FROM "public"."memberships"
        WHERE "tenantId" = $1 AND "memberId" = $2
        ORDER BY "endDate" DESC, "createdAt" DESC
        FOR UPDATE
        `,
        [tenantId, memberId]
      ),
    ]);

    const plan = planRes.rows[0];
    if (!plan || !plan.isActive) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership plan not found or inactive");
    }

    const now = new Date();
    const latestMs = existingMsRes.rows[0];
    const startDate = input.startDate
      ? new Date(input.startDate)
      : latestMs && latestMs.endDate > now
        ? latestMs.endDate
        : now;
    const endDate = addDays(startDate, plan.durationDays);
    const graceDays = settingsRes.rows[0]?.gracePeriodDays ?? 3;
    const graceEndDate = addDays(endDate, graceDays);

    // 4. Integer paisa financial calculations
    const packageFeePaisa = toPaisa(plan.priceBdt);
    const regFeePaisa = input.includeRegistrationFee ? toPaisa(plan.registrationFeeBdt) : 0;
    const discountPaisa = Math.min(
      packageFeePaisa + regFeePaisa,
      toPaisa(input.discountBdt)
    );
    const newChargePaisa = Math.max(0, packageFeePaisa + regFeePaisa - discountPaisa);

    const unpaidOldMemberships = existingMsRes.rows.filter(
      (m) => toPaisa(m.dueAmountBdt) > 0
    );
    const previousDuePaisa = unpaidOldMemberships.reduce(
      (sum, m) => sum + toPaisa(m.dueAmountBdt),
      0
    );

    const totalCombinedPayablePaisa = newChargePaisa + previousDuePaisa;
    const receivedPaisa = toPaisa(input.amountReceivedBdt);

    // Allocate received payment: first settle previous dues, then apply remainder to new membership
    let remainingPaymentPaisa = receivedPaisa;
    for (const oldMs of unpaidOldMemberships) {
      if (remainingPaymentPaisa <= 0) break;
      const oldDuePaisa = toPaisa(oldMs.dueAmountBdt);
      const settledPaisa = Math.min(oldDuePaisa, remainingPaymentPaisa);
      remainingPaymentPaisa -= settledPaisa;

      const nextOldPaidPaisa = toPaisa(oldMs.paidAmountBdt) + settledPaisa;
      const nextOldDuePaisa = Math.max(0, oldDuePaisa - settledPaisa);
      const nextOldPayStatus: PaymentStatus =
        nextOldDuePaisa === 0 ? "PAID" : "PARTIALLY_PAID";

      await client.query(
        `
        UPDATE "public"."memberships"
        SET "paidAmountBdt" = $1,
            "dueAmountBdt" = $2,
            "paymentStatus" = $3,
            "updatedAt" = $4
        WHERE "id" = $5 AND "tenantId" = $6
        `,
        [
          fromPaisa(nextOldPaidPaisa).toFixed(2),
          fromPaisa(nextOldDuePaisa).toFixed(2),
          nextOldPayStatus,
          now,
          oldMs.id,
          tenantId,
        ]
      );
    }

    const appliedToNewPaisa = Math.min(newChargePaisa, remainingPaymentPaisa);
    const newDuePaisa = Math.max(0, newChargePaisa - appliedToNewPaisa);
    const newPaymentStatus: PaymentStatus =
      newChargePaisa === 0 || newDuePaisa === 0
        ? "PAID"
        : appliedToNewPaisa > 0
          ? "PARTIALLY_PAID"
          : "UNPAID";

    const newMembershipId = crypto.randomUUID();
    await client.query(
      `
      INSERT INTO "public"."memberships" (
        "id", "tenantId", "memberId", "planId", "status", "paymentStatus",
        "startDate", "endDate", "graceEndDate",
        "packageFeeBdt", "registrationFeeBdt", "discountBdt",
        "totalPayableBdt", "paidAmountBdt", "dueAmountBdt",
        "notes", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, 'ACTIVE', $5,
        $6, $7, $8,
        $9, $10, $11,
        $12, $13, $14,
        $15, $16, $16
      )
      `,
      [
        newMembershipId,
        tenantId,
        memberId,
        plan.id,
        newPaymentStatus,
        startDate,
        endDate,
        graceEndDate,
        fromPaisa(packageFeePaisa).toFixed(2),
        fromPaisa(regFeePaisa).toFixed(2),
        fromPaisa(discountPaisa).toFixed(2),
        fromPaisa(newChargePaisa).toFixed(2),
        fromPaisa(appliedToNewPaisa).toFixed(2),
        fromPaisa(newDuePaisa).toFixed(2),
        input.notes ?? (latestMs ? `Renewal of ${latestMs.id}` : "Membership fee collection"),
        now,
      ]
    );

    await client.query(
      `UPDATE "public"."members" SET "status" = 'ACTIVE', "updatedAt" = $1 WHERE "id" = $2 AND "tenantId" = $3`,
      [now, memberId, tenantId]
    );

    const paymentId = crypto.randomUUID();
    const receiptNumber = `INV-${now.getUTCFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const senderMobile = input.senderMobile ? normalizeBDPhone(input.senderMobile) : null;
    const isMfs =
      input.paymentMethod === "BKASH" ||
      input.paymentMethod === "NAGAD" ||
      input.paymentMethod === "ROCKET";
    const paymentNote =
      input.notes ??
      (isMfs
        ? `Manual ${input.paymentMethod} collection at front desk`
        : "Membership renewal payment");

    await client.query(
      `
      INSERT INTO "public"."payments" (
        "id", "tenantId", "memberId", "membershipId", "purpose", "method",
        "amountBdt", "refundedAmountBdt", "transactionRef", "senderMobile",
        "verificationStatus", "verifiedById", "verifiedAt",
        "receiptNumber", "idempotencyKey", "paidAt", "notes", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, 'MEMBERSHIP', $5,
        $6, 0, $7, $8,
        'VERIFIED', $9, $10,
        $11, $12, $10, $13, $10, $10
      )
      `,
      [
        paymentId,
        tenantId,
        memberId,
        newMembershipId,
        input.paymentMethod,
        fromPaisa(receivedPaisa).toFixed(2),
        input.transactionRef ?? null,
        senderMobile,
        actorId,
        now,
        receiptNumber,
        input.idempotencyKey ?? null,
        paymentNote,
      ]
    );

    await client.query(
      `
      INSERT INTO "public"."audit_logs" (
        "id", "tenantId", "actorId", "action", "entityType", "entityId", "ipAddress", "metadata", "createdAt"
      ) VALUES ($1, $2, $3, 'MEMBERSHIP_RENEW_AND_PAY', 'Membership', $4, $5, $6::jsonb, $7)
      `,
      [
        crypto.randomUUID(),
        tenantId,
        actorId,
        newMembershipId,
        ipAddress ?? null,
        JSON.stringify({
          memberId,
          planId: plan.id,
          paymentId,
          receiptNumber,
          previousDueBdt: fromPaisa(previousDuePaisa),
          totalPayableBdt: fromPaisa(totalCombinedPayablePaisa),
          amountReceivedBdt: fromPaisa(receivedPaisa),
          remainingDueBdt: fromPaisa(
            Math.max(0, totalCombinedPayablePaisa - receivedPaisa)
          ),
        }),
        now,
      ]
    );

    await client.query("COMMIT");

    const invoice = await getInvoiceByPaymentId(tenantId, paymentId);
    // Include combined previous dues breakdown in the immediate post-renewal invoice response
    const combinedRemainingDuePaisa = Math.max(
      0,
      totalCombinedPayablePaisa - receivedPaisa
    );
    invoice.financial.totalPayableBdt = fromPaisa(totalCombinedPayablePaisa);
    invoice.financial.remainingDueBdt = fromPaisa(combinedRemainingDuePaisa);

    return {
      idempotentReplay: false,
      paymentId,
      membershipId: newMembershipId,
      previousDuesBdt: fromPaisa(previousDuePaisa),
      totalPayableBdt: fromPaisa(totalCombinedPayablePaisa),
      amountReceivedBdt: fromPaisa(receivedPaisa),
      remainingDueBdt: fromPaisa(combinedRemainingDuePaisa),
      invoice,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function freezeMemberMembership(
  tenantId: string,
  actorId: string,
  memberId: string,
  input: { reason?: string; frozenUntil?: string },
  ipAddress?: string | null
) {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    const msRes = await client.query<{ id: string; status: MembershipStatus }>(
      `
      SELECT "id", "status"
      FROM "public"."memberships"
      WHERE "memberId" = $1 AND "tenantId" = $2
      ORDER BY "startDate" DESC, "createdAt" DESC
      LIMIT 1
      FOR UPDATE
      `,
      [memberId, tenantId]
    );
    const ms = msRes.rows[0];
    if (!ms) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "No membership found for this member");
    }
    if (ms.status === "FROZEN") {
      throw new AppError(409, ERROR_CODES.CONFLICT, "Membership is already frozen");
    }

    const now = new Date();
    const frozenUntil = input.frozenUntil ? new Date(input.frozenUntil) : null;

    await client.query(
      `
      UPDATE "public"."memberships"
      SET "status" = 'FROZEN',
          "frozenAt" = $1,
          "frozenUntil" = $2,
          "frozenById" = $3,
          "freezeReason" = $4,
          "autoFrozenAt" = NULL,
          "updatedAt" = $1
      WHERE "id" = $5 AND "tenantId" = $6
      `,
      [now, frozenUntil, actorId, input.reason ?? "Manual freeze by admin", ms.id, tenantId]
    );

    await client.query(
      `UPDATE "public"."members" SET "status" = 'FROZEN', "updatedAt" = $1 WHERE "id" = $2 AND "tenantId" = $3`,
      [now, memberId, tenantId]
    );

    await client.query(
      `
      INSERT INTO "public"."audit_logs" (
        "id", "tenantId", "actorId", "action", "entityType", "entityId", "ipAddress", "metadata", "createdAt"
      ) VALUES ($1, $2, $3, 'MEMBERSHIP_FREEZE', 'Membership', $4, $5, $6::jsonb, $7)
      `,
      [
        crypto.randomUUID(),
        tenantId,
        actorId,
        ms.id,
        ipAddress ?? null,
        JSON.stringify({ memberId, reason: input.reason ?? null }),
        now,
      ]
    );

    await client.query("COMMIT");
    return { membershipId: ms.id, status: "FROZEN" as const, frozenAt: now.toISOString() };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function unfreezeMemberMembership(
  tenantId: string,
  actorId: string,
  memberId: string,
  input: { notes?: string },
  ipAddress?: string | null
) {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    const msRes = await client.query<{
      id: string;
      status: MembershipStatus;
      frozenAt: Date | null;
      endDate: Date;
      graceEndDate: Date | null;
    }>(
      `
      SELECT "id", "status", "frozenAt", "endDate", "graceEndDate"
      FROM "public"."memberships"
      WHERE "memberId" = $1 AND "tenantId" = $2
      ORDER BY "startDate" DESC, "createdAt" DESC
      LIMIT 1
      FOR UPDATE
      `,
      [memberId, tenantId]
    );
    const ms = msRes.rows[0];
    if (!ms) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "No membership found for this member");
    }
    if (ms.status !== "FROZEN") {
      throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Membership is not frozen");
    }

    const now = new Date();
    let endDate = ms.endDate;
    let graceEndDate = ms.graceEndDate;
    let extendedDays = 0;

    // Extend validity only by whole frozen days per gym policy
    if (ms.frozenAt) {
      extendedDays = Math.max(
        0,
        Math.floor((now.getTime() - ms.frozenAt.getTime()) / 86_400_000)
      );
      if (extendedDays > 0) {
        endDate = addDays(ms.endDate, extendedDays);
        if (ms.graceEndDate) {
          graceEndDate = addDays(ms.graceEndDate, extendedDays);
        }
      }
    }

    const nextStatus: MembershipStatus = endDate < now ? "EXPIRED" : "ACTIVE";

    await client.query(
      `
      UPDATE "public"."memberships"
      SET "status" = $1,
          "frozenAt" = NULL,
          "frozenUntil" = NULL,
          "autoFrozenAt" = NULL,
          "unfrozenAt" = $2,
          "unfrozenById" = $3,
          "endDate" = $4,
          "graceEndDate" = $5,
          "notes" = COALESCE($6, "notes"),
          "updatedAt" = $2
      WHERE "id" = $7 AND "tenantId" = $8
      `,
      [nextStatus, now, actorId, endDate, graceEndDate, input.notes ?? null, ms.id, tenantId]
    );

    await client.query(
      `UPDATE "public"."members" SET "status" = $1, "updatedAt" = $2 WHERE "id" = $3 AND "tenantId" = $4`,
      [nextStatus, now, memberId, tenantId]
    );

    await client.query(
      `
      INSERT INTO "public"."audit_logs" (
        "id", "tenantId", "actorId", "action", "entityType", "entityId", "ipAddress", "metadata", "createdAt"
      ) VALUES ($1, $2, $3, 'MEMBERSHIP_UNFREEZE', 'Membership', $4, $5, $6::jsonb, $7)
      `,
      [
        crypto.randomUUID(),
        tenantId,
        actorId,
        ms.id,
        ipAddress ?? null,
        JSON.stringify({ memberId, extendedDays, nextStatus }),
        now,
      ]
    );

    await client.query("COMMIT");
    return {
      membershipId: ms.id,
      status: nextStatus,
      extendedDays,
      endDate: endDate.toISOString(),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
