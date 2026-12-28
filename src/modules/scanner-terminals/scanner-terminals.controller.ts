import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as terminalsService from "./scanner-terminals.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const data = await terminalsService.listTerminals(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await terminalsService.createTerminal(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function updateStatus(req: Request, res: Response): Promise<void> {
  const data = await terminalsService.updateTerminalStatus(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body.status,
    req.ip
  );
  sendSuccess(res, data);
}
