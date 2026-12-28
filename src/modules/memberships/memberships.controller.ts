import type { Request, Response } from "express";
import { paginationQuerySchema } from "../../common/utils/pagination.js";
import { sendSuccess } from "../../common/utils/response.js";
import * as membershipsService from "./memberships.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const pagination = paginationQuerySchema.parse(req.query);
  const status = typeof req.query.status === "string" ? (req.query.status as never) : undefined;
  const paymentStatus =
    typeof req.query.paymentStatus === "string" ? (req.query.paymentStatus as never) : undefined;
  const bucket = typeof req.query.bucket === "string" ? (req.query.bucket as never) : undefined;
  const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;

  const result = await membershipsService.listMemberships(req.auth!.tenantId, {
    ...pagination,
    status,
    paymentStatus,
    bucket,
    memberId,
  });
  sendSuccess(res, result.items, 200, result.meta);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await membershipsService.createMembership(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function renew(req: Request, res: Response): Promise<void> {
  const data = await membershipsService.renewMembership(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function activate(req: Request, res: Response): Promise<void> {
  const data = await membershipsService.transitionMembershipStatus(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    "ACTIVATE",
    undefined,
    req.ip
  );
  sendSuccess(res, data);
}

export async function freeze(req: Request, res: Response): Promise<void> {
  const data = await membershipsService.transitionMembershipStatus(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    "FREEZE",
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function unfreeze(req: Request, res: Response): Promise<void> {
  const data = await membershipsService.transitionMembershipStatus(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    "UNFREEZE",
    undefined,
    req.ip
  );
  sendSuccess(res, data);
}

export async function suspend(req: Request, res: Response): Promise<void> {
  const data = await membershipsService.transitionMembershipStatus(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    "SUSPEND",
    undefined,
    req.ip
  );
  sendSuccess(res, data);
}
