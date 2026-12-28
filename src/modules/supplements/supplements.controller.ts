import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as supplementsService from "./supplements.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const lowStockOnly = req.query.lowStock === "true";
  const data = await supplementsService.listProducts(req.auth!.tenantId, lowStockOnly);
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await supplementsService.createProduct(req.auth!.tenantId, req.body);
  sendSuccess(res, data, 201);
}

export async function moveStock(req: Request, res: Response): Promise<void> {
  const data = await supplementsService.recordStockMovement(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body
  );
  sendSuccess(res, data, 201);
}
