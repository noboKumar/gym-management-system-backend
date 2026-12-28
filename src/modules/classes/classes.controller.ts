import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as classesService from "./classes.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const data = await classesService.listClasses(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await classesService.createClass(req.auth!.tenantId, req.body);
  sendSuccess(res, data, 201);
}

export async function listSessions(req: Request, res: Response): Promise<void> {
  const data = await classesService.listClassSessions(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function createSession(req: Request, res: Response): Promise<void> {
  const data = await classesService.createClassSession(req.auth!.tenantId, req.body);
  sendSuccess(res, data, 201);
}

export async function bookSession(req: Request, res: Response): Promise<void> {
  const data = await classesService.bookClassSession(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    String(req.params.id),
    req.body.memberId
  );
  sendSuccess(res, data, 201);
}

export async function cancelBooking(req: Request, res: Response): Promise<void> {
  const data = await classesService.cancelBooking(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    String(req.params.id)
  );
  sendSuccess(res, data);
}
