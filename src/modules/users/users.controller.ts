import type { Request, Response } from "express";
import { paginationQuerySchema } from "../../common/utils/pagination.js";
import { sendSuccess } from "../../common/utils/response.js";
import * as usersService from "./users.service.js";

export async function listUsers(req: Request, res: Response): Promise<void> {
  const pagination = paginationQuerySchema.parse(req.query);
  const role = typeof req.query.role === "string" ? (req.query.role as never) : undefined;
  const status = typeof req.query.status === "string" ? (req.query.status as never) : undefined;

  const result = await usersService.listUsers(req.auth!.tenantId, {
    ...pagination,
    role,
    status,
  });
  sendSuccess(res, result.items, 200, result.meta);
}

export async function createUser(req: Request, res: Response): Promise<void> {
  const data = await usersService.createUser(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function updateStatus(req: Request, res: Response): Promise<void> {
  const data = await usersService.updateUserStatus(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body.status,
    req.ip
  );
  sendSuccess(res, data);
}
