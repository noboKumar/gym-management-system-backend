import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { ApprovalStatus, MembershipStatus, UserRole } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { db } from "../../config/database.js";

async function generateNextMemberCode(tenantId: string): Promise<string> {
  const existing = await db.orm.public.Member.where({ tenantId }).all();
  const nextNumber = 1001 + existing.length;
  return `IH-${nextNumber}`;
}

export async function listMembers(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  params: PaginationParams & {
    status?: MembershipStatus;
    approvalStatus?: ApprovalStatus;
    assignedTrainerId?: string;
  }
) {
  let trainerScopeId: string | undefined;
  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({
      userId: actor.userId,
      tenantId,
    }).first();
    if (!trainer) {
      return { items: [], meta: buildPaginationMeta(params.page, params.limit, 0) };
    }
    trainerScopeId = trainer.id;
  }

  const all = await db.orm.public.Member.where({ tenantId })
    .include("assignedTrainer")
    .all();

  const filtered = all.filter((m) => {
    if (m.deletedAt !== null) return false;
    if (trainerScopeId && m.assignedTrainerId !== trainerScopeId) return false;
    if (params.status && m.status !== params.status) return false;
    if (params.approvalStatus && m.approvalStatus !== params.approvalStatus) return false;
    if (params.assignedTrainerId && m.assignedTrainerId !== params.assignedTrainerId) return false;
    if (params.search) {
      const q = params.search.toLowerCase();
      const match =
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.includes(q) ||
        (m.email?.toLowerCase().includes(q) ?? false);
      if (!match) return false;
    }
    return true;
  });

  filtered.sort((a, b) =>
    params.sortOrder === "asc"
      ? a.createdAt.getTime() - b.createdAt.getTime()
      : b.createdAt.getTime() - a.createdAt.getTime()
  );

  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  return {
    items: filtered.slice(start, start + params.limit),
    meta: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getMemberById(
  tenantId: string,
  memberId: string,
  actor: { userId: string; role: UserRole }
) {
  const member = await db.orm.public.Member.where({ id: memberId, tenantId })
    .include("assignedTrainer")
    .include("memberships")
    .first();

  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  if (actor.role === "MEMBER" && member.userId !== actor.userId) {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only access your own member profile");
  }

  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({
      userId: actor.userId,
      tenantId,
    }).first();
    if (!trainer || member.assignedTrainerId !== trainer.id) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "Member is not assigned to you");
    }
  }

  return member;
}

export async function getMyMemberProfile(tenantId: string, userId: string) {
  const member = await db.orm.public.Member.where({ userId, tenantId })
    .include("assignedTrainer")
    .include("memberships")
    .first();
  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
  }
  return member;
}

export async function createMember(
  tenantId: string,
  actorId: string,
  input: {
    userId?: string;
    fullName: string;
    phone: string;
    email?: string;
    photoUrl?: string;
    gender?: string;
    dateOfBirth?: Date;
    address?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    assignedTrainerId?: string;
    notes?: string;
    autoApprove: boolean;
  },
  ipAddress?: string | null
) {
  const phone = normalizeBDPhone(input.phone);
  if (!phone) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
  }

  const existing = await db.orm.public.Member.where({ tenantId, phone }).first();
  if (existing && existing.deletedAt === null) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Member with this mobile number already exists");
  }

  const emergencyPhone = input.emergencyContactPhone
    ? normalizeBDPhone(input.emergencyContactPhone)
    : null;

  const memberCode = await generateNextMemberCode(tenantId);

  const created = await db.orm.public.Member.create({
    tenantId,
    userId: input.userId ?? null,
    memberCode,
    fullName: input.fullName,
    phone,
    email: input.email?.toLowerCase() ?? null,
    photoUrl: input.photoUrl ?? null,
    gender: input.gender ?? null,
    dateOfBirth: input.dateOfBirth ?? null,
    address: input.address ?? null,
    emergencyContactName: input.emergencyContactName ?? null,
    emergencyContactPhone: emergencyPhone,
    assignedTrainerId: input.assignedTrainerId ?? null,
    notes: input.notes ?? null,
    approvalStatus: input.autoApprove ? "APPROVED" : "PENDING",
    status: "PENDING",
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBER_CREATED",
    entityType: "Member",
    entityId: created.id,
    metadata: { memberCode },
    ipAddress,
  });

  return created;
}

export async function updateMember(
  tenantId: string,
  actorId: string,
  memberId: string,
  input: Partial<{
    userId: string;
    fullName: string;
    phone: string;
    email: string;
    photoUrl: string;
    gender: string;
    dateOfBirth: Date;
    address: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    assignedTrainerId: string;
    notes: string;
  }>,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
  if (!existing || existing.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  let phone: string | undefined;
  if (input.phone) {
    const normalized = normalizeBDPhone(input.phone);
    if (!normalized) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
    }
    phone = normalized;
  }

  const emergencyPhone = input.emergencyContactPhone
    ? normalizeBDPhone(input.emergencyContactPhone)
    : undefined;

  const updated = await db.orm.public.Member.where({ id: memberId }).updateFirst({
    ...(input.userId !== undefined ? { userId: input.userId } : {}),
    ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    ...(phone !== undefined ? { phone } : {}),
    ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
    ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
    ...(input.gender !== undefined ? { gender: input.gender } : {}),
    ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
    ...(input.address !== undefined ? { address: input.address } : {}),
    ...(input.emergencyContactName !== undefined
      ? { emergencyContactName: input.emergencyContactName }
      : {}),
    ...(emergencyPhone !== undefined ? { emergencyContactPhone: emergencyPhone } : {}),
    ...(input.assignedTrainerId !== undefined
      ? { assignedTrainerId: input.assignedTrainerId }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBER_UPDATED",
    entityType: "Member",
    entityId: memberId,
    ipAddress,
  });

  return updated;
}

export async function setMemberApproval(
  tenantId: string,
  actorId: string,
  memberId: string,
  approvalStatus: "APPROVED" | "REJECTED",
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
  if (!existing || existing.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  const updated = await db.orm.public.Member.where({ id: memberId }).updateFirst({
    approvalStatus,
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: `MEMBER_${approvalStatus}`,
    entityType: "Member",
    entityId: memberId,
    ipAddress,
  });

  return updated;
}

export async function deleteMember(
  tenantId: string,
  actorId: string,
  memberId: string,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
  if (!existing || existing.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  await db.orm.public.Member.where({ id: memberId }).updateFirst({
    deletedAt: new Date(),
    status: "SUSPENDED",
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBER_DELETED",
    entityType: "Member",
    entityId: memberId,
    ipAddress,
  });
}

export async function submitJoinRequest(
  tenantId: string,
  userId: string,
  input: {
    fullName: string;
    phone: string;
    email?: string;
    planId?: string;
    preferredStartDate?: Date;
    notes?: string;
  }
) {
  const phone = normalizeBDPhone(input.phone);
  if (!phone) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
  }

  const existingPending = await db.orm.public.JoinRequest.where({
    tenantId,
    userId,
    status: "PENDING",
  }).first();
  if (existingPending) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      "You already have a pending membership application for this gym"
    );
  }

  return db.orm.public.JoinRequest.create({
    tenantId,
    userId,
    fullName: input.fullName,
    phone,
    email: input.email?.toLowerCase() ?? null,
    planId: input.planId ?? null,
    preferredStartDate: input.preferredStartDate ?? null,
    notes: input.notes ?? null,
    status: "PENDING",
  });
}

export async function listJoinRequests(
  tenantId: string,
  actor: { userId: string; role: UserRole }
) {
  if (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") {
    return db.orm.public.JoinRequest.where({ tenantId }).include("plan").all();
  }
  return db.orm.public.JoinRequest.where({ tenantId, userId: actor.userId })
    .include("plan")
    .all();
}

export async function reviewJoinRequest(
  tenantId: string,
  actorId: string,
  requestId: string,
  input: { decision: "APPROVED" | "REJECTED"; notes?: string },
  ipAddress?: string | null
) {
  const reqRecord = await db.orm.public.JoinRequest.where({ id: requestId, tenantId }).first();
  if (!reqRecord) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Join request not found");
  }
  if (reqRecord.status !== "PENDING") {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Join request has already been reviewed");
  }

  const updated = await db.orm.public.JoinRequest.where({ id: requestId }).updateFirst({
    status: input.decision,
    reviewedById: actorId,
    reviewedAt: new Date(),
    ...(input.notes ? { notes: input.notes } : {}),
  });

  if (input.decision === "APPROVED") {
    const existingMember =
      (reqRecord.userId
        ? await db.orm.public.Member.where({ tenantId, userId: reqRecord.userId }).first()
        : null) ??
      (await db.orm.public.Member.where({
        tenantId,
        phone: reqRecord.phone,
      }).first());

    if (!existingMember) {
      const memberCode = await generateNextMemberCode(tenantId);
      await db.orm.public.Member.create({
        tenantId,
        userId: reqRecord.userId,
        memberCode,
        fullName: reqRecord.fullName,
        phone: reqRecord.phone,
        email: reqRecord.email,
        approvalStatus: "APPROVED",
        status: "PENDING",
      });
    } else {
      await db.orm.public.Member.where({ id: existingMember.id }).updateFirst({
        userId: reqRecord.userId ?? existingMember.userId,
        approvalStatus: "APPROVED",
      });
    }
    if (reqRecord.userId) {
      await db.orm.public.User.where({ id: reqRecord.userId }).updateFirst({
        role: "MEMBER",
      });
    }
  }

  if (reqRecord.userId) {
    await db.orm.public.Notification.create({
      tenantId,
      userId: reqRecord.userId,
      type: "JOIN_REQUEST",
      title:
        input.decision === "APPROVED"
          ? "Membership Application Approved"
          : "Membership Application Rejected",
      body:
        input.decision === "APPROVED"
          ? "Your gym membership application has been approved. You now have Member Portal access."
          : `Your membership application was rejected.${input.notes ? ` Reason: ${input.notes}` : ""}`,
      isRead: false,
    });
  }

  await recordAuditLog({
    tenantId,
    actorId,
    action: `JOIN_REQUEST_${input.decision}`,
    entityType: "JoinRequest",
    entityId: requestId,
    ipAddress,
  });

  return updated;
}
