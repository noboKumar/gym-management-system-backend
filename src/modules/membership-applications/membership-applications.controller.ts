import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as applicationsService from "./membership-applications.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const status =
    typeof req.query.status === "string"
      ? (req.query.status as "PENDING" | "APPROVED" | "REJECTED")
      : undefined;
  const items = await applicationsService.listApplications(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    status
  );
  sendSuccess(res, items);
}

export async function getById(req: Request, res: Response): Promise<void> {
  const item = await applicationsService.getApplicationById(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    String(req.params.id)
  );
  sendSuccess(res, item);
}

export async function approve(req: Request, res: Response): Promise<void> {
  const result = await applicationsService.approveApplication(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    {
      planId: req.body?.planId,
      startDate: req.body?.startDate,
      notes: req.body?.notes,
    },
    req.ip
  );
  sendSuccess(res, result);
}

export async function reject(req: Request, res: Response): Promise<void> {
  const reason = req.body?.rejectionReason ?? req.body?.notes;
  const result = await applicationsService.rejectApplication(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    reason,
    req.ip
  );
  sendSuccess(res, result);
}
