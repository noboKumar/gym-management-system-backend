import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as applicationsService from "./membership-applications.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const status =
    typeof req.query.status === "string"
      ? (req.query.status as "PENDING" | "APPROVED" | "REJECTED")
      : undefined;
  const sort =
    req.query.sort === "oldest" ? ("oldest" as const) : ("latest" as const);
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const page = typeof req.query.page === "string" ? Number(req.query.page) : 1;
  const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 10;

  const result = await applicationsService.listApplications(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    {
      status,
      sort,
      search,
      page: Number.isFinite(page) && page > 0 ? page : 1,
      limit: Number.isFinite(limit) && limit > 0 ? limit : 10,
    }
  );
  sendSuccess(res, result.items, 200, result.meta);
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
