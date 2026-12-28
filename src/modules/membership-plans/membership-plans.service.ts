import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { PackageDurationType } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { toDecimal } from "../../common/utils/money.js";
import { db } from "../../config/database.js";

const DEFAULT_TENANT_SLUG = "iron-house-fitness";

export async function listPublicPlans(tenantSlug?: string) {
  const slug = tenantSlug?.trim() || DEFAULT_TENANT_SLUG;
  const tenant = await db.orm.public.Tenant.where({ slug }).first();
  if (!tenant || !tenant.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Gym tenant not found");
  }
  return db.orm.public.MembershipPlan.where({ tenantId: tenant.id, isActive: true }).all();
}

export async function listPlans(tenantId: string, includeInactive = false) {
  if (includeInactive) {
    return db.orm.public.MembershipPlan.where({ tenantId }).all();
  }
  return db.orm.public.MembershipPlan.where({ tenantId, isActive: true }).all();
}

export async function createPlan(
  tenantId: string,
  actorId: string,
  input: {
    name: string;
    slug: string;
    description?: string;
    durationType: PackageDurationType;
    durationDays: number;
    priceBdt: number;
    registrationFeeBdt: number;
    features: string[];
    isPopular: boolean;
    isActive: boolean;
  },
  ipAddress?: string | null
) {
  const existing = await db.orm.public.MembershipPlan.where({
    tenantId,
    slug: input.slug,
  }).first();
  if (existing) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Plan slug already exists");
  }

  const created = await db.orm.public.MembershipPlan.create({
    tenantId,
    name: input.name,
    slug: input.slug,
    description: input.description ?? null,
    durationType: input.durationType,
    durationDays: input.durationDays,
    priceBdt: toDecimal(input.priceBdt),
    registrationFeeBdt: toDecimal(input.registrationFeeBdt),
    features: input.features,
    isPopular: input.isPopular,
    isActive: input.isActive,
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBERSHIP_PLAN_CREATED",
    entityType: "MembershipPlan",
    entityId: created.id,
    ipAddress,
  });

  return created;
}

export async function updatePlan(
  tenantId: string,
  actorId: string,
  planId: string,
  input: Partial<{
    name: string;
    slug: string;
    description: string;
    durationType: PackageDurationType;
    durationDays: number;
    priceBdt: number;
    registrationFeeBdt: number;
    features: string[];
    isPopular: boolean;
    isActive: boolean;
  }>,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.MembershipPlan.where({ id: planId, tenantId }).first();
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership plan not found");
  }

  const updated = await db.orm.public.MembershipPlan.where({ id: planId }).updateFirst({
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.slug !== undefined ? { slug: input.slug } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.durationType !== undefined ? { durationType: input.durationType } : {}),
    ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
    ...(input.priceBdt !== undefined ? { priceBdt: toDecimal(input.priceBdt) } : {}),
    ...(input.registrationFeeBdt !== undefined
      ? { registrationFeeBdt: toDecimal(input.registrationFeeBdt) }
      : {}),
    ...(input.features !== undefined ? { features: input.features } : {}),
    ...(input.isPopular !== undefined ? { isPopular: input.isPopular } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBERSHIP_PLAN_UPDATED",
    entityType: "MembershipPlan",
    entityId: planId,
    ipAddress,
  });

  return updated;
}
