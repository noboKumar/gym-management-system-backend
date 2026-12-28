import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as progressService from "./progress.service.js";

export async function listByMember(req: Request, res: Response): Promise<void> {
  const data = await progressService.listProgress(
    req.auth!.tenantId,
    String(req.params.memberId),
    { userId: req.auth!.userId, role: req.auth!.role }
  );
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await progressService.recordProgress(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    req.body
  );
  sendSuccess(res, data, 201);
}
