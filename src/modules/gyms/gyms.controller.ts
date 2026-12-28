import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as gymsService from "./gyms.service.js";

export async function getBranding(req: Request, res: Response): Promise<void> {
  const tenantSlug = typeof req.query.tenant === "string" ? req.query.tenant : undefined;
  const data = await gymsService.getPublicGymBranding(tenantSlug);
  sendSuccess(res, data);
}

export async function getSettings(req: Request, res: Response): Promise<void> {
  const data = await gymsService.getGymSettings(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function updateSettings(req: Request, res: Response): Promise<void> {
  const data = await gymsService.updateGymSettings(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}
