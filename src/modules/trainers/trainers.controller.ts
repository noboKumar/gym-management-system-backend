import type { Request, Response } from "express";
import { paginationQuerySchema } from "../../common/utils/pagination.js";
import { sendSuccess } from "../../common/utils/response.js";
import * as trainersService from "./trainers.service.js";

export async function listPublic(req: Request, res: Response): Promise<void> {
  const tenantSlug =
    typeof req.query.tenantSlug === "string" ? req.query.tenantSlug : undefined;
  const data = await trainersService.listPublicTrainers(tenantSlug);
  sendSuccess(res, data);
}

export async function list(req: Request, res: Response): Promise<void> {
  const pagination = paginationQuerySchema.parse(req.query);
  const status = typeof req.query.status === "string" ? (req.query.status as never) : undefined;
  const result = await trainersService.listTrainers(req.auth!.tenantId, {
    ...pagination,
    status,
  });
  sendSuccess(res, result.items, 200, result.meta);
}

export async function getById(req: Request, res: Response): Promise<void> {
  const data = await trainersService.getTrainerById(req.auth!.tenantId, String(req.params.id));
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await trainersService.createTrainer(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const data = await trainersService.updateTrainer(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await trainersService.deleteTrainer(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.ip
  );
  sendSuccess(res, { deleted: true });
}
