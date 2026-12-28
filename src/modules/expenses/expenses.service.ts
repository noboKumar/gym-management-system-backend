import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { ExpenseCategory, PaymentMethod } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { toDecimal, toNumber } from "../../common/utils/money.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { db } from "../../config/database.js";

export async function listExpenses(
  tenantId: string,
  params: PaginationParams & { category?: ExpenseCategory; month?: string }
) {
  const all = await db.orm.public.Expense.where({ tenantId }).all();
  const filtered = all.filter((e) => {
    if (params.category && e.category !== params.category) return false;
    if (params.month && e.expenseDate.toISOString().slice(0, 7) !== params.month) return false;
    if (params.search) {
      const q = params.search.toLowerCase();
      if (!e.title.toLowerCase().includes(q) && !(e.reference?.toLowerCase().includes(q) ?? false)) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) =>
    params.sortOrder === "asc"
      ? a.expenseDate.getTime() - b.expenseDate.getTime()
      : b.expenseDate.getTime() - a.expenseDate.getTime()
  );

  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  return {
    items: filtered.slice(start, start + params.limit),
    meta: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function createExpense(
  tenantId: string,
  actorId: string,
  input: {
    category: ExpenseCategory;
    title: string;
    amountBdt: number;
    method: PaymentMethod;
    expenseDate: Date;
    reference?: string;
    notes?: string;
  },
  ipAddress?: string | null
) {
  const created = await db.orm.public.Expense.create({
    tenantId,
    category: input.category,
    title: input.title,
    amountBdt: toDecimal(input.amountBdt),
    method: input.method,
    expenseDate: input.expenseDate,
    reference: input.reference ?? null,
    notes: input.notes ?? null,
    recordedById: actorId,
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "EXPENSE_CREATED",
    entityType: "Expense",
    entityId: created.id,
    metadata: { category: input.category, amountBdt: input.amountBdt },
    ipAddress,
  });

  return created;
}

export async function updateExpense(
  tenantId: string,
  actorId: string,
  expenseId: string,
  input: Partial<{
    category: ExpenseCategory;
    title: string;
    amountBdt: number;
    method: PaymentMethod;
    expenseDate: Date;
    reference: string;
    notes: string;
  }>,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Expense.where({ id: expenseId, tenantId }).first();
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Expense not found");
  }

  const updated = await db.orm.public.Expense.where({ id: expenseId }).updateFirst({
    ...(input.category !== undefined ? { category: input.category } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.amountBdt !== undefined ? { amountBdt: toDecimal(input.amountBdt) } : {}),
    ...(input.method !== undefined ? { method: input.method } : {}),
    ...(input.expenseDate !== undefined ? { expenseDate: input.expenseDate } : {}),
    ...(input.reference !== undefined ? { reference: input.reference } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "EXPENSE_UPDATED",
    entityType: "Expense",
    entityId: expenseId,
    ipAddress,
  });

  return updated;
}

export async function deleteExpense(
  tenantId: string,
  actorId: string,
  expenseId: string,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Expense.where({ id: expenseId, tenantId }).first();
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Expense not found");
  }

  await db.orm.public.Expense.where({ id: expenseId }).deleteFirst();

  await recordAuditLog({
    tenantId,
    actorId,
    action: "EXPENSE_DELETED",
    entityType: "Expense",
    entityId: expenseId,
    ipAddress,
  });
}

export async function getExpenseSummary(tenantId: string, month?: string) {
  const targetMonth = month ?? new Date().toISOString().slice(0, 7);
  const [expenses, payments] = await Promise.all([
    db.orm.public.Expense.where({ tenantId }).all(),
    db.orm.public.Payment.where({ tenantId, verificationStatus: "VERIFIED" }).all(),
  ]);

  const monthExpenses = expenses.filter(
    (e) => e.expenseDate.toISOString().slice(0, 7) === targetMonth
  );
  const monthPayments = payments.filter(
    (p) => p.paidAt.toISOString().slice(0, 7) === targetMonth
  );

  const byCategory: Record<string, number> = {};
  let totalExpensesBdt = 0;
  for (const e of monthExpenses) {
    const amt = toNumber(e.amountBdt);
    totalExpensesBdt += amt;
    byCategory[e.category] = (byCategory[e.category] ?? 0) + amt;
  }

  const grossCollectionsBdt = monthPayments.reduce(
    (sum, p) => sum + Math.max(0, toNumber(p.amountBdt) - toNumber(p.refundedAmountBdt)),
    0
  );

  return {
    month: targetMonth,
    currency: "BDT",
    grossCollectionsBdt,
    totalExpensesBdt,
    estimatedOperatingBalanceBdt: grossCollectionsBdt - totalExpensesBdt,
    byCategory,
  };
}
