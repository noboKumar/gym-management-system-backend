import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as reportsService from "./reports.service.js";

export async function financial(req: Request, res: Response): Promise<void> {
  const month = typeof req.query.month === "string" ? req.query.month : undefined;
  const data = await reportsService.getFinancialReport(req.auth!.tenantId, month);
  sendSuccess(res, data);
}

export async function attendance(req: Request, res: Response): Promise<void> {
  const month = typeof req.query.month === "string" ? req.query.month : undefined;
  const data = await reportsService.getAttendanceReport(req.auth!.tenantId, month);
  sendSuccess(res, data);
}
