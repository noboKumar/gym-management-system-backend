import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as cardsService from "./membership-cards.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const data = await cardsService.listCards(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function getMe(req: Request, res: Response): Promise<void> {
  const data = await cardsService.getMyCard(req.auth!.tenantId, req.auth!.userId);
  sendSuccess(res, data);
}

export async function generate(req: Request, res: Response): Promise<void> {
  const data = await cardsService.generateCards(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body.memberIds,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function rotate(req: Request, res: Response): Promise<void> {
  const data = await cardsService.rotateCardToken(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.memberId),
    req.ip
  );
  sendSuccess(res, data);
}

export async function revoke(req: Request, res: Response): Promise<void> {
  const data = await cardsService.revokeCard(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.memberId),
    req.ip
  );
  sendSuccess(res, data);
}
