import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { UserRole } from "../../common/types/domain.js";
import { toDecimal } from "../../common/utils/money.js";
import { db } from "../../config/database.js";

async function assertProgressAccess(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  memberId: string
): Promise<void> {
  if (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") return;

  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own || own.id !== memberId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only access your own progress");
    }
    return;
  }

  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({ userId: actor.userId, tenantId }).first();
    if (!trainer) throw new AppError(403, ERROR_CODES.FORBIDDEN, "Trainer profile not found");
    const member = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
    const pt = await db.orm.public.PtEnrollment.where({
      tenantId,
      memberId,
      trainerId: trainer.id,
    }).first();
    if ((!member || member.assignedTrainerId !== trainer.id) && !pt) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "Member is not assigned to you");
    }
    return;
  }

  throw new AppError(403, ERROR_CODES.FORBIDDEN, "Access denied");
}

export async function listProgress(
  tenantId: string,
  memberId: string,
  actor: { userId: string; role: UserRole }
) {
  await assertProgressAccess(tenantId, actor, memberId);
  const rows = await db.orm.public.ProgressMeasurement.where({ tenantId, memberId }).all();
  return rows.sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
}

export async function recordProgress(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  input: {
    memberId?: string;
    recordedAt: Date;
    weightKg?: number;
    waistCm?: number;
    chestCm?: number;
    armsCm?: number;
    hipsCm?: number;
    strengthNotes?: string;
    notes?: string;
    photoUrl?: string;
  }
) {
  let targetMemberId = input.memberId;
  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own) throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
    targetMemberId = own.id;
  }
  if (!targetMemberId) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "memberId is required");
  }

  await assertProgressAccess(tenantId, actor, targetMemberId);

  return db.orm.public.ProgressMeasurement.create({
    tenantId,
    memberId: targetMemberId,
    recordedById: actor.userId,
    recordedAt: input.recordedAt,
    weightKg: input.weightKg !== undefined ? toDecimal(input.weightKg) : null,
    waistCm: input.waistCm !== undefined ? toDecimal(input.waistCm) : null,
    chestCm: input.chestCm !== undefined ? toDecimal(input.chestCm) : null,
    armsCm: input.armsCm !== undefined ? toDecimal(input.armsCm) : null,
    hipsCm: input.hipsCm !== undefined ? toDecimal(input.hipsCm) : null,
    strengthNotes: input.strengthNotes ?? null,
    notes: input.notes ?? null,
    photoUrl: input.photoUrl ?? null,
  });
}
