import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as ptService from "./personal-training.service.js";

export async function listPackages(req: Request, res: Response): Promise<void> {
  const includeInactive = req.query.includeInactive === "true";
  const data = await ptService.listPtPackages(req.auth!.tenantId, includeInactive);
  sendSuccess(res, data);
}

export async function createPackage(req: Request, res: Response): Promise<void> {
  const data = await ptService.createPtPackage(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function updatePackage(req: Request, res: Response): Promise<void> {
  const data = await ptService.updatePtPackage(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function listEnrollments(req: Request, res: Response): Promise<void> {
  const data = await ptService.listPtEnrollments(req.auth!.tenantId, {
    userId: req.auth!.userId,
    role: req.auth!.role,
  });
  sendSuccess(res, data);
}

export async function createEnrollment(req: Request, res: Response): Promise<void> {
  const data = await ptService.createPtEnrollment(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function assignTrainer(req: Request, res: Response): Promise<void> {
  const data = await ptService.assignPtTrainer(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body.trainerId,
    req.ip
  );
  sendSuccess(res, data);
}

export async function suspendEnrollment(req: Request, res: Response): Promise<void> {
  const data = await ptService.suspendPtEnrollment(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.ip
  );
  sendSuccess(res, data);
}

export async function useSession(req: Request, res: Response): Promise<void> {
  const data = await ptService.recordPtSessionUsed(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    String(req.params.id),
    req.ip
  );
  sendSuccess(res, data);
}
