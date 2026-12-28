import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { UserRole } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { toDecimal, toNumber } from "../../common/utils/money.js";
import { db } from "../../config/database.js";

export async function listPtPackages(tenantId: string, includeInactive = false) {
  if (includeInactive) {
    return db.orm.public.PtPackage.where({ tenantId }).all();
  }
  return db.orm.public.PtPackage.where({ tenantId, isActive: true }).all();
}

export async function createPtPackage(
  tenantId: string,
  actorId: string,
  input: {
    name: string;
    description?: string;
    durationDays: number;
    sessionsPerWeek: number;
    totalSessions: number;
    priceBdt: number;
    isActive: boolean;
  },
  ipAddress?: string | null
) {
  const created = await db.orm.public.PtPackage.create({
    tenantId,
    name: input.name,
    description: input.description ?? null,
    durationDays: input.durationDays,
    sessionsPerWeek: input.sessionsPerWeek,
    totalSessions: input.totalSessions,
    priceBdt: toDecimal(input.priceBdt),
    isActive: input.isActive,
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "PT_PACKAGE_CREATED",
    entityType: "PtPackage",
    entityId: created.id,
    ipAddress,
  });

  return created;
}

export async function updatePtPackage(
  tenantId: string,
  actorId: string,
  packageId: string,
  input: Partial<{
    name: string;
    description: string;
    durationDays: number;
    sessionsPerWeek: number;
    totalSessions: number;
    priceBdt: number;
    isActive: boolean;
  }>,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.PtPackage.where({ id: packageId, tenantId }).first();
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "PT package not found");
  }

  const updated = await db.orm.public.PtPackage.where({ id: packageId }).updateFirst({
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
    ...(input.sessionsPerWeek !== undefined ? { sessionsPerWeek: input.sessionsPerWeek } : {}),
    ...(input.totalSessions !== undefined ? { totalSessions: input.totalSessions } : {}),
    ...(input.priceBdt !== undefined ? { priceBdt: toDecimal(input.priceBdt) } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "PT_PACKAGE_UPDATED",
    entityType: "PtPackage",
    entityId: packageId,
    ipAddress,
  });

  return updated;
}

export async function listPtEnrollments(
  tenantId: string,
  actor: { userId: string; role: UserRole }
) {
  const all = await db.orm.public.PtEnrollment.where({ tenantId })
    .include("member")
    .include("package")
    .include("trainer")
    .all();

  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own) return [];
    return all.filter((e) => e.memberId === own.id);
  }

  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({ userId: actor.userId, tenantId }).first();
    if (!trainer) return [];
    return all.filter((e) => e.trainerId === trainer.id);
  }

  return all;
}

export async function createPtEnrollment(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  input: { memberId?: string; packageId: string; trainerId?: string; notes?: string },
  ipAddress?: string | null
) {
  let targetMemberId = input.memberId;
  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
    }
    targetMemberId = own.id;
  }

  if (!targetMemberId) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "memberId is required");
  }

  const member = await db.orm.public.Member.where({ id: targetMemberId, tenantId }).first();
  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member not found");
  }

  const pkg = await db.orm.public.PtPackage.where({ id: input.packageId, tenantId }).first();
  if (!pkg || !pkg.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "PT package not found or inactive");
  }

  if (input.trainerId) {
    const trainer = await db.orm.public.Trainer.where({
      id: input.trainerId,
      tenantId,
    }).first();
    if (!trainer || trainer.deletedAt !== null) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Trainer not found");
    }
  }

  const totalFee = toNumber(pkg.priceBdt);
  const created = await db.orm.public.PtEnrollment.create({
    tenantId,
    memberId: member.id,
    packageId: pkg.id,
    trainerId: input.trainerId ?? null,
    status: "PENDING_PAYMENT",
    paymentStatus: "UNPAID",
    totalSessions: pkg.totalSessions,
    remainingSessions: pkg.totalSessions,
    totalFeeBdt: toDecimal(totalFee),
    paidAmountBdt: toDecimal(0),
    dueAmountBdt: toDecimal(totalFee),
    notes: input.notes ?? null,
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "PT_ENROLLMENT_CREATED",
    entityType: "PtEnrollment",
    entityId: created.id,
    metadata: { memberId: member.id, packageId: pkg.id },
    ipAddress,
  });

  return created;
}

export async function assignPtTrainer(
  tenantId: string,
  actorId: string,
  enrollmentId: string,
  trainerId: string,
  ipAddress?: string | null
) {
  const enrollment = await db.orm.public.PtEnrollment.where({
    id: enrollmentId,
    tenantId,
  })
    .include("package")
    .first();
  if (!enrollment) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "PT enrollment not found");
  }

  const trainer = await db.orm.public.Trainer.where({ id: trainerId, tenantId }).first();
  if (!trainer || trainer.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Trainer not found");
  }

  const now = new Date();
  const durationDays = enrollment.package?.durationDays ?? 30;
  const endDate = new Date(now.getTime());
  endDate.setUTCDate(endDate.getUTCDate() + durationDays);

  const nextStatus =
    enrollment.paymentStatus === "PAID" || enrollment.paymentStatus === "PARTIALLY_PAID"
      ? "ACTIVE"
      : enrollment.status === "PENDING_ASSIGNMENT"
        ? "ACTIVE"
        : enrollment.status;

  const updated = await db.orm.public.PtEnrollment.where({ id: enrollmentId }).updateFirst({
    trainerId,
    status: nextStatus,
    ...(nextStatus === "ACTIVE" && !enrollment.startDate
      ? { startDate: now, endDate }
      : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "PT_TRAINER_ASSIGNED",
    entityType: "PtEnrollment",
    entityId: enrollmentId,
    metadata: { trainerId },
    ipAddress,
  });

  return updated;
}

export async function suspendPtEnrollment(
  tenantId: string,
  actorId: string,
  enrollmentId: string,
  ipAddress?: string | null
) {
  const enrollment = await db.orm.public.PtEnrollment.where({
    id: enrollmentId,
    tenantId,
  }).first();
  if (!enrollment) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "PT enrollment not found");
  }

  const updated = await db.orm.public.PtEnrollment.where({ id: enrollmentId }).updateFirst({
    status: "SUSPENDED",
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "PT_ENROLLMENT_SUSPENDED",
    entityType: "PtEnrollment",
    entityId: enrollmentId,
    ipAddress,
  });

  return updated;
}

export async function recordPtSessionUsed(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  enrollmentId: string,
  ipAddress?: string | null
) {
  const enrollment = await db.orm.public.PtEnrollment.where({
    id: enrollmentId,
    tenantId,
  }).first();
  if (!enrollment) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "PT enrollment not found");
  }

  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({ userId: actor.userId, tenantId }).first();
    if (!trainer || enrollment.trainerId !== trainer.id) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "You are not assigned to this PT enrollment");
    }
  }

  if (enrollment.status !== "ACTIVE") {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "PT enrollment is not active");
  }
  if (enrollment.remainingSessions <= 0) {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "No remaining PT sessions");
  }

  const remaining = enrollment.remainingSessions - 1;
  const updated = await db.orm.public.PtEnrollment.where({ id: enrollmentId }).updateFirst({
    remainingSessions: remaining,
    status: remaining === 0 ? "COMPLETED" : "ACTIVE",
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "PT_SESSION_RECORDED",
    entityType: "PtEnrollment",
    entityId: enrollmentId,
    metadata: { remainingSessions: remaining },
    ipAddress,
  });

  return updated;
}
