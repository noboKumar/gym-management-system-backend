import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as tenantsService from "./tenants.service.js";

export async function getCurrent(req: Request, res: Response): Promise<void> {
  const data = await tenantsService.getCurrentTenant(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function list(_req: Request, res: Response): Promise<void> {
  const data = await tenantsService.listTenants();
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await tenantsService.createTenant(req.body);
  sendSuccess(res, data, 201);
}
