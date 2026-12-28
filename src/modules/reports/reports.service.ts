import { pgPool } from "../../config/database.js";

export async function getFinancialReport(tenantId: string, month?: string) {
  const targetMonth = month ?? new Date().toISOString().slice(0, 7);
  const start = new Date(`${targetMonth}-01T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);

  const [paymentAgg, expenseAgg, duesAgg] = await Promise.all([
    pgPool.query<{
      gross_collections: string | null;
      total_refunds: string | null;
      pt_revenue: string | null;
    }>(
      `
      SELECT
        COALESCE(SUM("amountBdt"), 0)::text AS gross_collections,
        COALESCE(SUM("refundedAmountBdt"), 0)::text AS total_refunds,
        COALESCE(SUM(CASE WHEN "purpose" = 'PT' THEN "amountBdt" - "refundedAmountBdt" ELSE 0 END), 0)::text AS pt_revenue
      FROM "public"."payments"
      WHERE "tenantId" = $1
        AND "verificationStatus" IN ('VERIFIED', 'REFUNDED')
        AND "paidAt" >= $2
        AND "paidAt" < $3
      `,
      [tenantId, start, end]
    ),
    pgPool.query<{ total_expenses: string | null }>(
      `
      SELECT COALESCE(SUM("amountBdt"), 0)::text AS total_expenses
      FROM "public"."expenses"
      WHERE "tenantId" = $1
        AND "expenseDate" >= $2
        AND "expenseDate" < $3
      `,
      [tenantId, start, end]
    ),
    pgPool.query<{ total_dues: string | null }>(
      `
      SELECT COALESCE(SUM("dueAmountBdt"), 0)::text AS total_dues
      FROM "public"."memberships"
      WHERE "tenantId" = $1
        AND "dueAmountBdt" > 0
      `,
      [tenantId]
    ),
  ]);

  const grossCollectionsBdt = Number(paymentAgg.rows[0]?.gross_collections ?? 0);
  const totalRefundsBdt = Number(paymentAgg.rows[0]?.total_refunds ?? 0);
  const netCollectionsBdt = grossCollectionsBdt - totalRefundsBdt;
  const ptRevenueBdt = Number(paymentAgg.rows[0]?.pt_revenue ?? 0);
  const totalExpensesBdt = Number(expenseAgg.rows[0]?.total_expenses ?? 0);
  const outstandingDuesBdt = Number(duesAgg.rows[0]?.total_dues ?? 0);

  return {
    month: targetMonth,
    currency: "BDT",
    grossCollectionsBdt,
    totalRefundsBdt,
    netCollectionsBdt,
    ptRevenueBdt,
    totalExpensesBdt,
    estimatedOperatingBalanceBdt: netCollectionsBdt - totalExpensesBdt,
    outstandingDuesBdt,
  };
}

export async function getAttendanceReport(tenantId: string, month?: string) {
  const targetMonth = month ?? new Date().toISOString().slice(0, 7);
  const start = new Date(`${targetMonth}-01T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);

  const result = await pgPool.query<{
    total_visits: string;
    unique_members: string;
    avg_duration_minutes: string | null;
    rejected_attempts: string;
  }>(
    `
    SELECT
      COUNT(*) FILTER (WHERE "state" != 'REJECTED')::text AS total_visits,
      COUNT(DISTINCT "memberId") FILTER (WHERE "state" != 'REJECTED')::text AS unique_members,
      ROUND(AVG("durationMinutes") FILTER (WHERE "durationMinutes" IS NOT NULL))::text AS avg_duration_minutes,
      COUNT(*) FILTER (WHERE "state" = 'REJECTED')::text AS rejected_attempts
    FROM "public"."attendance_sessions"
    WHERE "tenantId" = $1
      AND "checkInAt" >= $2
      AND "checkInAt" < $3
    `,
    [tenantId, start, end]
  );

  return {
    month: targetMonth,
    totalVisits: Number(result.rows[0]?.total_visits ?? 0),
    uniqueMembers: Number(result.rows[0]?.unique_members ?? 0),
    averageDurationMinutes: Number(result.rows[0]?.avg_duration_minutes ?? 0),
    rejectedAttempts: Number(result.rows[0]?.rejected_attempts ?? 0),
  };
}
