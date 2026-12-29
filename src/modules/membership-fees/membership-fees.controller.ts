import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as membershipFeesService from "./membership-fees.service.js";
import { listMembershipFeesQuerySchema } from "./membership-fees.validation.js";

export async function list(req: Request, res: Response): Promise<void> {
  const query = listMembershipFeesQuerySchema.parse(req.query);
  const result = await membershipFeesService.listMembershipFees(req.auth!.tenantId, query);
  sendSuccess(
    res,
    { summary: result.summary, items: result.items },
    200,
    result.meta
  );
}

export async function memberDetail(req: Request, res: Response): Promise<void> {
  const year = req.query.year ? Number(req.query.year) : undefined;
  const data = await membershipFeesService.getMemberFeeDetail(
    req.auth!.tenantId,
    String(req.params.memberId),
    Number.isFinite(year) ? year : undefined
  );
  sendSuccess(res, data);
}

export async function renewAndPay(req: Request, res: Response): Promise<void> {
  const data = await membershipFeesService.renewAndReceivePayment(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.memberId),
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function freeze(req: Request, res: Response): Promise<void> {
  const data = await membershipFeesService.freezeMemberMembership(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.memberId),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function unfreeze(req: Request, res: Response): Promise<void> {
  const data = await membershipFeesService.unfreezeMemberMembership(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.memberId),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function getInvoice(req: Request, res: Response): Promise<void> {
  const data = await membershipFeesService.getInvoiceByPaymentId(
    req.auth!.tenantId,
    String(req.params.paymentId)
  );
  sendSuccess(res, data);
}
