import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as plansService from "./membership-plans.service.js";

export async function listPublic(req: Request, res: Response): Promise<void> {
  const tenantSlug = typeof req.query.tenant === "string" ? req.query.tenant : undefined;
  const data = await plansService.listPublicPlans(tenantSlug);
  sendSuccess(res, data);
}

export async function list(req: Request, res: Response): Promise<void> {
  const includeInactive = req.query.includeInactive === "true";
  const data = await plansService.listPlans(req.auth!.tenantId, includeInactive);
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await plansService.createPlan(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const data = await plansService.updatePlan(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}
