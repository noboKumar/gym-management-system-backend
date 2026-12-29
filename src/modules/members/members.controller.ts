import type { Request, Response } from "express";
import { paginationQuerySchema } from "../../common/utils/pagination.js";
import { sendSuccess } from "../../common/utils/response.js";
import * as membersService from "./members.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  const pagination = paginationQuerySchema.parse(req.query);
  const status = typeof req.query.status === "string" ? (req.query.status as never) : undefined;
  const approvalStatus =
    typeof req.query.approvalStatus === "string" ? (req.query.approvalStatus as never) : undefined;
  const assignedTrainerId =
    typeof req.query.assignedTrainerId === "string" ? req.query.assignedTrainerId : undefined;
  const paymentStatus =
    typeof req.query.paymentStatus === "string" ? (req.query.paymentStatus as never) : undefined;
  const expiryBucket =
    typeof req.query.expiryBucket === "string" ? (req.query.expiryBucket as never) : undefined;

  const result = await membersService.listMembers(
    req.auth!.tenantId,
    { userId: req.auth!.userId, role: req.auth!.role },
    {
      ...pagination,
      status,
      approvalStatus,
      assignedTrainerId,
      paymentStatus,
      expiryBucket,
    }
  );
  sendSuccess(res, result.items, 200, result.meta);
}

export async function getMe(req: Request, res: Response): Promise<void> {
  const data = await membersService.getMyMemberProfile(req.auth!.tenantId, req.auth!.userId);
  sendSuccess(res, data);
}

export async function acknowledgeWelcome(req: Request, res: Response): Promise<void> {
  const data = await membersService.acknowledgeMemberWelcome(
    req.auth!.tenantId,
    req.auth!.userId,
    req.ip
  );
  sendSuccess(res, data);
}

export async function getById(req: Request, res: Response): Promise<void> {
  const data = await membersService.getMemberById(req.auth!.tenantId, String(req.params.id), {
    userId: req.auth!.userId,
    role: req.auth!.role,
  });
  sendSuccess(res, data);
}

export async function create(req: Request, res: Response): Promise<void> {
  const data = await membersService.createMember(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function registerWalkIn(req: Request, res: Response): Promise<void> {
  const data = await membersService.registerWalkInMember(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body,
    req.ip
  );
  sendSuccess(res, data, 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const data = await membersService.updateMember(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}

export async function approve(req: Request, res: Response): Promise<void> {
  const data = await membersService.setMemberApproval(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    "APPROVED",
    req.ip
  );
  sendSuccess(res, data);
}

export async function reject(req: Request, res: Response): Promise<void> {
  const data = await membersService.setMemberApproval(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    "REJECTED",
    req.ip
  );
  sendSuccess(res, data);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await membersService.deleteMember(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.ip
  );
  sendSuccess(res, { deleted: true });
}

export async function submitJoinRequest(req: Request, res: Response): Promise<void> {
  const data = await membersService.submitJoinRequest(
    req.auth!.tenantId,
    req.auth!.userId,
    req.body
  );
  sendSuccess(res, data, 201);
}

export async function listJoinRequests(req: Request, res: Response): Promise<void> {
  const data = await membersService.listJoinRequests(req.auth!.tenantId, {
    userId: req.auth!.userId,
    role: req.auth!.role,
  });
  sendSuccess(res, data);
}

export async function reviewJoinRequest(req: Request, res: Response): Promise<void> {
  const data = await membersService.reviewJoinRequest(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}
