import type { Request, Response } from "express";
import { sendSuccess } from "../../common/utils/response.js";
import * as workoutService from "./workout-plans.service.js";

export async function listByMember(req: Request, res: Response): Promise<void> {
  const data = await workoutService.listWorkoutPlansByMember(
    req.auth!.tenantId,
    String(req.params.memberId),
    { userId: req.auth!.userId, role: req.auth!.role }
  );
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await workoutService.createWorkoutPlan(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const data = await workoutService.updateWorkoutPlan(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function publish(req: Request, res: Response): Promise<void> {
  const data = await workoutService.publishWorkoutPlan(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    String(req.params.id),
    req.ip
  );
  sendSuccess(res, data);
}

export async function logCompletion(req: Request, res: Response): Promise<void> {
  const data = await workoutService.logWorkoutCompletion(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body
  );
  sendSuccess(res, data, 201);
}
