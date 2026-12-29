import type { Request, Response } from "express";
import { paginationQuerySchema } from "../../common/utils/pagination.js";
import { sendSuccess } from "../../common/utils/response.js";
import * as paymentsService from "./payments.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const pagination = paginationQuerySchema.parse(req.query);
  const method = typeof req.query.method === "string" ? (req.query.method as never) : undefined;
  const purpose = typeof req.query.purpose === "string" ? (req.query.purpose as never) : undefined;
  const verificationStatus =
    typeof req.query.verificationStatus === "string"
      ? (req.query.verificationStatus as never)
      : undefined;
  const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;
  const dateFrom = typeof req.query.dateFrom === "string" ? req.query.dateFrom : undefined;
  const dateTo = typeof req.query.dateTo === "string" ? req.query.dateTo : undefined;

  const result = await paymentsService.listPayments(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    { ...pagination, method, purpose, verificationStatus, memberId, dateFrom, dateTo }
  );
  sendSuccess(res, result.items, 200, result.meta);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await paymentsService.createPayment(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function verify(req: Request, res: Response): Promise<void> {
  const data = await paymentsService.verifyPayment(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function refund(req: Request, res: Response): Promise<void> {
  const data = await paymentsService.refundPayment(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}
