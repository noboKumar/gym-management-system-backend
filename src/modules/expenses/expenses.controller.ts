import type { Request, Response } from "express";
import { paginationQuerySchema } from "../../common/utils/pagination.js";
import { sendSuccess } from "../../common/utils/response.js";
import * as expensesService from "./expenses.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const pagination = paginationQuerySchema.parse(req.query);
  const category = typeof req.query.category === "string" ? (req.query.category as never) : undefined;
  const month = typeof req.query.month === "string" ? req.query.month : undefined;

  const result = await expensesService.listExpenses(req.auth!.tenantId, {
    ...pagination,
    category,
    month,
  });
  sendSuccess(res, result.items, 200, result.meta);
}

export async function summary(req: Request, res: Response): Promise<void> {
  const month = typeof req.query.month === "string" ? req.query.month : undefined;
  const data = await expensesService.getExpenseSummary(req.auth!.tenantId, month);
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await expensesService.createExpense(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const data = await expensesService.updateExpense(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await expensesService.deleteExpense(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.ip
  );
  sendSuccess(res, { deleted: true });
}
