import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as notificationsService from "./notifications.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const result = await notificationsService.listMyNotifications(
    req.auth!.tenantId,
    req.auth!.userId,
    req.auth!.role
  );
  sendSuccess(res, result.items, 200, result.meta);
}

export async function markMemberRequestsRead(req: Request, res: Response): Promise<void> {
  const data = await notificationsService.markMemberRequestNotificationsAsRead(
    req.auth!.tenantId,
    req.auth!.userId
  );
  sendSuccess(res, data);
}

export async function markRead(req: Request, res: Response): Promise<void> {
  const data = await notificationsService.markAsRead(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id)
  );
  sendSuccess(res, data);
}
