import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { recordAuditLog, type JsonValue } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import { db } from "../../config/database.js";

const DEFAULT_TENANT_SLUG = "iron-house-fitness";

export async function getPublicGymBranding(tenantSlug?: string) {
  const slug = tenantSlug?.trim() || DEFAULT_TENANT_SLUG;
  const tenant = await db.orm.public.Tenant.where({ slug })
    .include("settings")
    .first();

  if (!tenant || !tenant.isActive || !tenant.settings) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Gym branding not found");
  }

  const s = tenant.settings;
  return {
    tenantId: tenant.id,
    slug: tenant.slug,
    gymName: s.gymName,
    tagline: s.tagline,
    logoUrl: s.logoUrl,
    address: s.address,
    phone: s.phone,
    email: s.email,
    currency: s.currency,
    timezone: s.timezone,
    defaultLanguage: s.defaultLanguage,
    branding: s.brandingJson,
  };
}

export async function getGymSettings(tenantId: string) {
  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  if (!settings) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Gym settings not found");
  }
  return settings;
}

export async function updateGymSettings(
  tenantId: string,
  actorId: string,
  input: {
    gymName?: string;
    tagline?: string | null;
    logoUrl?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    timezone?: string;
    defaultLanguage?: "EN" | "BN" | "MIXED";
    receiptFooter?: string | null;
    gracePeriodDays?: number;
    allowDueCheckIn?: boolean;
    attendanceCooldownSec?: number;
    ptEnabled?: boolean;
    brandingJson?: Record<string, unknown> | null;
  },
  ipAddress?: string | null
) {
  const existing = await getGymSettings(tenantId);
  const normalizedPhone =
    input.phone === undefined
      ? undefined
      : input.phone === null
        ? null
        : (normalizeBDPhone(input.phone) ?? input.phone);

  const updated = await db.orm.public.GymSettings.where({ id: existing.id }).updateFirst({
    ...(input.gymName !== undefined ? { gymName: input.gymName } : {}),
    ...(input.tagline !== undefined ? { tagline: input.tagline } : {}),
    ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
    ...(input.address !== undefined ? { address: input.address } : {}),
    ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
    ...(input.email !== undefined ? { email: input.email } : {}),
    ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
    ...(input.defaultLanguage !== undefined ? { defaultLanguage: input.defaultLanguage } : {}),
    ...(input.receiptFooter !== undefined ? { receiptFooter: input.receiptFooter } : {}),
    ...(input.gracePeriodDays !== undefined ? { gracePeriodDays: input.gracePeriodDays } : {}),
    ...(input.allowDueCheckIn !== undefined ? { allowDueCheckIn: input.allowDueCheckIn } : {}),
    ...(input.attendanceCooldownSec !== undefined
      ? { attendanceCooldownSec: input.attendanceCooldownSec }
      : {}),
    ...(input.ptEnabled !== undefined ? { ptEnabled: input.ptEnabled } : {}),
    ...(input.brandingJson !== undefined
      ? { brandingJson: input.brandingJson as { [key: string]: JsonValue } | null }
      : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "GYM_SETTINGS_UPDATED",
    entityType: "GymSettings",
    entityId: existing.id,
    ipAddress,
  });

  return updated;
}
