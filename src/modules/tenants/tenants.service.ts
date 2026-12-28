import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { db } from "../../config/database.js";

export async function getCurrentTenant(tenantId: string) {
  const tenant = await db.orm.public.Tenant.where({ id: tenantId })
    .include("settings")
    .first();
  if (!tenant) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Tenant not found");
  }
  return tenant;
}

export async function createTenant(input: {
  slug: string;
  name: string;
  domain?: string;
  gymName?: string;
  timezone?: string;
}) {
  const existing = await db.orm.public.Tenant.where({ slug: input.slug }).first();
  if (existing) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Tenant slug already exists");
  }

  return db.transaction(async (tx) => {
    const tenant = await tx.orm.public.Tenant.create({
      slug: input.slug,
      name: input.name,
      domain: input.domain ?? null,
      isActive: true,
    });

    const settings = await tx.orm.public.GymSettings.create({
      tenantId: tenant.id,
      gymName: input.gymName ?? input.name,
      currency: "BDT",
      timezone: input.timezone ?? "Asia/Dhaka",
      defaultLanguage: "EN",
    });

    return { ...tenant, settings };
  });
}

export async function listTenants() {
  return db.orm.public.Tenant.include("settings").all();
}
