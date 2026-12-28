import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as authService from "./auth.service.js";

export async function getMe(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const data = await authService.getMe(auth.userId, auth.tenantId);
  sendSuccess(res, data);
}
