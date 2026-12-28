import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as dashboardService from "./dashboard.service.js";

export async function adminDashboard(req: Request, res: Response): Promise<void> {
  const data = await dashboardService.getAdminDashboard(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function trainerDashboard(req: Request, res: Response): Promise<void> {
  const data = await dashboardService.getTrainerDashboard(req.auth!.tenantId, req.auth!.userId);
  sendSuccess(res, data);
}

export async function memberDashboard(req: Request, res: Response): Promise<void> {
  const data = await dashboardService.getMemberDashboard(req.auth!.tenantId, req.auth!.userId);
  sendSuccess(res, data);
}
