import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { db } from "../../config/database.js";
import type { AuthUserDto } from "./auth.types.js";

function toAuthUserDto(user: {
  id: string;
  tenantId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: AuthUserDto["role"];
  status: AuthUserDto["status"];
  lastLoginAt: Date | null;
}): AuthUserDto {
  return {
    id: user.id,
    tenantId: user.tenantId,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
  };
}

export async function getMe(userId: string, tenantId: string) {
  const user = await db.orm.public.User.where({ id: userId, tenantId })
    .include("memberProfile")
    .include("trainerProfile")
    .first();

  if (!user || user.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found");
  }

  const tenant = await db.orm.public.Tenant.where({ id: tenantId })
    .include("settings")
    .first();

  return {
    user: toAuthUserDto(user),
    member: user.memberProfile
      ? {
          id: user.memberProfile.id,
          memberCode: user.memberProfile.memberCode,
          status: user.memberProfile.status,
          approvalStatus: user.memberProfile.approvalStatus,
        }
      : null,
    trainer: user.trainerProfile
      ? {
          id: user.trainerProfile.id,
          status: user.trainerProfile.status,
          specializations: user.trainerProfile.specializations,
        }
      : null,
    tenant: tenant
      ? {
          id: tenant.id,
          slug: tenant.slug,
          name: tenant.name,
          settings: tenant.settings
            ? {
                gymName: tenant.settings.gymName,
                tagline: tenant.settings.tagline,
                logoUrl: tenant.settings.logoUrl,
                currency: tenant.settings.currency,
                timezone: tenant.settings.timezone,
                defaultLanguage: tenant.settings.defaultLanguage,
                gracePeriodDays: tenant.settings.gracePeriodDays,
                allowDueCheckIn: tenant.settings.allowDueCheckIn,
                attendanceCooldownSec: tenant.settings.attendanceCooldownSec,
                ptEnabled: tenant.settings.ptEnabled,
              }
            : null,
        }
      : null,
  };
}
