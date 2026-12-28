import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { CompensationModel, TrainerStatus } from "../../common/types/domain.js";
import { recordAuditLog, type JsonValue } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { generateOpaqueToken } from "../../common/utils/crypto.js";
import { toDecimal } from "../../common/utils/money.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { auth } from "../../config/better-auth.js";
import { db } from "../../config/database.js";

const DEFAULT_TENANT_SLUG = "iron-house-fitness";

export async function listPublicTrainers(tenantSlug?: string) {
  const slug = tenantSlug?.trim() || DEFAULT_TENANT_SLUG;
  const tenant = await db.orm.public.Tenant.where({ slug }).first();
  if (!tenant || !tenant.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Gym tenant not found");
  }
  const trainers = await db.orm.public.Trainer.where({
    tenantId: tenant.id,
    status: "ACTIVE",
  }).all();

  return trainers
    .filter((t) => t.deletedAt === null)
    .map((t) => ({
      id: t.id,
      fullName: t.fullName,
      specializations: t.specializations,
      bio: t.bio,
      photoUrl: t.photoUrl,
    }));
}

export async function listTrainers(
  tenantId: string,
  params: PaginationParams & { status?: TrainerStatus }
) {
  const all = await db.orm.public.Trainer.where({ tenantId }).all();
  const filtered = all.filter((t) => {
    if (t.deletedAt !== null) return false;
    if (params.status && t.status !== params.status) return false;
    if (params.search) {
      const q = params.search.toLowerCase();
      const match =
        t.fullName.toLowerCase().includes(q) ||
        t.phone.includes(q) ||
        (t.email?.toLowerCase().includes(q) ?? false) ||
        t.specializations.some((s) => s.toLowerCase().includes(q));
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

export async function getTrainerById(tenantId: string, trainerId: string) {
  const trainer = await db.orm.public.Trainer.where({ id: trainerId, tenantId }).first();
  if (!trainer || trainer.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Trainer not found");
  }
  return trainer;
}

export async function getTrainerByUserId(tenantId: string, userId: string) {
  const trainer = await db.orm.public.Trainer.where({ userId, tenantId }).first();
  if (!trainer || trainer.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Trainer profile not found");
  }
  return trainer;
}

export async function createTrainer(
  tenantId: string,
  actorId: string,
  input: {
    userId?: string;
    fullName: string;
    phone: string;
    email?: string;
    password?: string;
    photoUrl?: string;
    specializations: string[];
    bio?: string;
    availabilityJson?: Record<string, unknown>;
    compensationModel: CompensationModel;
    baseSalaryBdt: number;
    perSessionRateBdt: number;
    commissionPercent: number;
    status: TrainerStatus;
  },
  ipAddress?: string | null
) {
  const phone = normalizeBDPhone(input.phone);
  if (!phone) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
  }

  const existing = await db.orm.public.Trainer.where({ tenantId, phone }).first();
  if (existing && existing.deletedAt === null) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Trainer with this mobile number already exists");
  }

  let resolvedUserId = input.userId ?? null;
  const emailLower = input.email?.toLowerCase() ?? null;

  if (!resolvedUserId && emailLower) {
    const existingGymUser = await db.orm.public.User.where({
      tenantId,
      email: emailLower,
    }).first();

    if (existingGymUser) {
      if (existingGymUser.role === "ADMIN" || existingGymUser.role === "SUPER_ADMIN") {
        throw new AppError(
          409,
          ERROR_CODES.CONFLICT,
          "Cannot convert an administrator account into a trainer"
        );
      }
      await db.orm.public.User.where({ id: existingGymUser.id }).updateFirst({
        role: "TRAINER",
        phone: existingGymUser.phone ?? phone,
      });
      resolvedUserId = existingGymUser.id;
    } else {
      const tempPassword = input.password ?? `${generateOpaqueToken(12)}Aa1!`;
      const signUpResult = await auth.api.signUpEmail({
        body: {
          email: emailLower,
          password: tempPassword,
          name: input.fullName,
        },
      });
      const authUserId = signUpResult?.user?.id;
      if (authUserId) {
        const gymUser = await db.orm.public.User.where({ authUserId }).first();
        if (gymUser) {
          await db.orm.public.User.where({ id: gymUser.id }).updateFirst({
            role: "TRAINER",
            phone,
          });
          resolvedUserId = gymUser.id;
        }
      }
    }
  }

  const created = await db.orm.public.Trainer.create({
    tenantId,
    userId: resolvedUserId,
    fullName: input.fullName,
    phone,
    email: emailLower,
    photoUrl: input.photoUrl ?? null,
    specializations: input.specializations,
    bio: input.bio ?? null,
    availabilityJson: (input.availabilityJson as { [key: string]: JsonValue }) ?? undefined,
    compensationModel: input.compensationModel,
    baseSalaryBdt: toDecimal(input.baseSalaryBdt),
    perSessionRateBdt: toDecimal(input.perSessionRateBdt),
    commissionPercent: toDecimal(input.commissionPercent),
    status: input.status,
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "TRAINER_CREATED",
    entityType: "Trainer",
    entityId: created.id,
    ipAddress,
  });

  return created;
}

export async function updateTrainer(
  tenantId: string,
  actorId: string,
  trainerId: string,
  input: Partial<{
    userId: string;
    fullName: string;
    phone: string;
    email: string;
    photoUrl: string;
    specializations: string[];
    bio: string;
    availabilityJson: Record<string, unknown>;
    compensationModel: CompensationModel;
    baseSalaryBdt: number;
    perSessionRateBdt: number;
    commissionPercent: number;
    status: TrainerStatus;
  }>,
  ipAddress?: string | null
) {
  await getTrainerById(tenantId, trainerId);
  let phone: string | undefined;
  if (input.phone) {
    const normalized = normalizeBDPhone(input.phone);
    if (!normalized) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid Bangladeshi mobile number");
    }
    phone = normalized;
  }

  const updated = await db.orm.public.Trainer.where({ id: trainerId }).updateFirst({
    ...(input.userId !== undefined ? { userId: input.userId } : {}),
    ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    ...(phone !== undefined ? { phone } : {}),
    ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
    ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
    ...(input.specializations !== undefined ? { specializations: input.specializations } : {}),
    ...(input.bio !== undefined ? { bio: input.bio } : {}),
    ...(input.availabilityJson !== undefined
      ? { availabilityJson: input.availabilityJson as { [key: string]: JsonValue } }
      : {}),
    ...(input.compensationModel !== undefined
      ? { compensationModel: input.compensationModel }
      : {}),
    ...(input.baseSalaryBdt !== undefined
      ? { baseSalaryBdt: toDecimal(input.baseSalaryBdt) }
      : {}),
    ...(input.perSessionRateBdt !== undefined
      ? { perSessionRateBdt: toDecimal(input.perSessionRateBdt) }
      : {}),
    ...(input.commissionPercent !== undefined
      ? { commissionPercent: toDecimal(input.commissionPercent) }
      : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "TRAINER_UPDATED",
    entityType: "Trainer",
    entityId: trainerId,
    ipAddress,
  });

  return updated;
}

export async function deleteTrainer(
  tenantId: string,
  actorId: string,
  trainerId: string,
  ipAddress?: string | null
) {
  await getTrainerById(tenantId, trainerId);
  await db.orm.public.Trainer.where({ id: trainerId }).updateFirst({
    deletedAt: new Date(),
    status: "INACTIVE",
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "TRAINER_DELETED",
    entityType: "Trainer",
    entityId: trainerId,
    ipAddress,
  });
}
