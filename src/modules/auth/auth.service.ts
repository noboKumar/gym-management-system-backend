import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { normalizeBDPhone } from "../../common/utils/bd-phone.js";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../../common/utils/crypto.js";
import { db } from "../../config/database.js";
import { env } from "../../config/env.js";
import type { AuthUserDto, LoginResult, RequestMeta } from "./auth.types.js";

const DEFAULT_TENANT_SLUG = "iron-house-fitness";

async function resolveTenant(tenantSlug?: string) {
  const slug = tenantSlug?.trim() || DEFAULT_TENANT_SLUG;
  const tenant = await db.orm.public.Tenant.where({ slug }).first();
  if (!tenant || !tenant.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Gym tenant not found or inactive");
  }
  return tenant;
}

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

export async function login(
  input: { identifier: string; password: string; tenantSlug?: string },
  meta: RequestMeta
): Promise<LoginResult> {
  const tenant = await resolveTenant(input.tenantSlug);
  const normalizedPhone = normalizeBDPhone(input.identifier);
  const emailLower = input.identifier.includes("@") ? input.identifier.toLowerCase() : null;

  const user = emailLower
    ? await db.orm.public.User.where({ tenantId: tenant.id, email: emailLower }).first()
    : normalizedPhone
      ? await db.orm.public.User.where({ tenantId: tenant.id, phone: normalizedPhone }).first()
      : null;

  if (!user || user.deletedAt !== null) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Invalid credentials");
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    await recordAuditLog({
      tenantId: tenant.id,
      actorId: user.id,
      action: "AUTH_LOGIN_FAILED",
      entityType: "User",
      entityId: user.id,
      ipAddress: meta.ipAddress,
    });
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Invalid credentials");
  }

  if (user.status !== "ACTIVE") {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, `Account is ${user.status.toLowerCase()}`);
  }

  const sessionToken = generateOpaqueToken(32);
  const tokenHash = hashToken(sessionToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlHours * 60 * 60 * 1000);
  const now = new Date();

  await db.orm.public.Session.create({
    tenantId: tenant.id,
    userId: user.id,
    tokenHash,
    userAgent: meta.userAgent ?? null,
    ipAddress: meta.ipAddress ?? null,
    expiresAt,
  });

  await db.orm.public.User.where({ id: user.id }).updateFirst({ lastLoginAt: now });

  await recordAuditLog({
    tenantId: tenant.id,
    actorId: user.id,
    action: "AUTH_LOGIN",
    entityType: "User",
    entityId: user.id,
    ipAddress: meta.ipAddress,
  });

  return {
    user: toAuthUserDto({ ...user, lastLoginAt: now }),
    sessionToken,
    expiresAt,
  };
}

export async function register(
  input: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    tenantSlug?: string;
  },
  meta: RequestMeta
): Promise<LoginResult> {
  const tenant = await resolveTenant(input.tenantSlug);
  const email = input.email ? input.email.toLowerCase() : null;
  const phone = input.phone ? normalizeBDPhone(input.phone) : null;

  if (email) {
    const existingEmail = await db.orm.public.User.where({ tenantId: tenant.id, email }).first();
    if (existingEmail) {
      throw new AppError(409, ERROR_CODES.CONFLICT, "An account with this email already exists");
    }
  }
  if (phone) {
    const existingPhone = await db.orm.public.User.where({ tenantId: tenant.id, phone }).first();
    if (existingPhone) {
      throw new AppError(409, ERROR_CODES.CONFLICT, "An account with this mobile number already exists");
    }
  }

  const passwordHash = await hashPassword(input.password);
  const sessionToken = generateOpaqueToken(32);
  const tokenHash = hashToken(sessionToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlHours * 60 * 60 * 1000);

  const user = await db.orm.public.User.create({
    tenantId: tenant.id,
    email,
    phone,
    passwordHash,
    fullName: input.fullName,
    role: "USER",
    status: "ACTIVE",
  });

  await db.orm.public.Session.create({
    tenantId: tenant.id,
    userId: user.id,
    tokenHash,
    userAgent: meta.userAgent ?? null,
    ipAddress: meta.ipAddress ?? null,
    expiresAt,
  });

  await recordAuditLog({
    tenantId: tenant.id,
    actorId: user.id,
    action: "AUTH_REGISTER",
    entityType: "User",
    entityId: user.id,
    ipAddress: meta.ipAddress,
  });

  return {
    user: toAuthUserDto(user),
    sessionToken,
    expiresAt,
  };
}

export async function logout(
  sessionId: string,
  tenantId: string,
  userId: string,
  ipAddress?: string | null
): Promise<void> {
  await db.orm.public.Session.where({ id: sessionId }).updateFirst({
    revokedAt: new Date(),
  });

  await recordAuditLog({
    tenantId,
    actorId: userId,
    action: "AUTH_LOGOUT",
    entityType: "Session",
    entityId: sessionId,
    ipAddress,
  });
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
                currency: tenant.settings.currency,
                timezone: tenant.settings.timezone,
                defaultLanguage: tenant.settings.defaultLanguage,
              }
            : null,
        }
      : null,
  };
}

export async function refreshSession(sessionId: string, _tenantId: string): Promise<{ expiresAt: Date }> {
  const expiresAt = new Date(Date.now() + env.sessionTtlHours * 60 * 60 * 1000);
  await db.orm.public.Session.where({ id: sessionId }).updateFirst({ expiresAt });
  return { expiresAt };
}

export async function changePassword(
  userId: string,
  tenantId: string,
  currentSessionId: string,
  input: { currentPassword: string; newPassword: string },
  ipAddress?: string | null
): Promise<void> {
  const user = await db.orm.public.User.where({ id: userId, tenantId }).first();
  if (!user || user.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found");
  }

  const valid = await verifyPassword(user.passwordHash, input.currentPassword);
  if (!valid) {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Current password is incorrect");
  }

  const newHash = await hashPassword(input.newPassword);
  await db.orm.public.User.where({ id: userId }).updateFirst({ passwordHash: newHash });

  // Revoke all other active sessions for this user
  const now = new Date();
  const sessions = await db.orm.public.Session.where({ userId, tenantId }).all();
  for (const s of sessions) {
    if (s.id !== currentSessionId && s.revokedAt === null) {
      await db.orm.public.Session.where({ id: s.id }).updateFirst({ revokedAt: now });
    }
  }

  await recordAuditLog({
    tenantId,
    actorId: userId,
    action: "AUTH_PASSWORD_CHANGED",
    entityType: "User",
    entityId: userId,
    ipAddress,
  });
}

export async function requestPasswordReset(input: {
  identifier: string;
  tenantSlug?: string;
}): Promise<{ requested: true; resetTokenForDev?: string }> {
  const tenant = await resolveTenant(input.tenantSlug);
  const normalizedPhone = normalizeBDPhone(input.identifier);
  const emailLower = input.identifier.includes("@") ? input.identifier.toLowerCase() : null;

  const user = emailLower
    ? await db.orm.public.User.where({ tenantId: tenant.id, email: emailLower }).first()
    : normalizedPhone
      ? await db.orm.public.User.where({ tenantId: tenant.id, phone: normalizedPhone }).first()
      : null;

  if (!user || user.deletedAt !== null) {
    return { requested: true };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  await db.orm.public.PasswordResetToken.create({
    userId: user.id,
    tokenHash,
    expiresAt,
  });

  await recordAuditLog({
    tenantId: tenant.id,
    actorId: user.id,
    action: "AUTH_PASSWORD_RESET_REQUESTED",
    entityType: "User",
    entityId: user.id,
  });

  return env.isProduction
    ? { requested: true }
    : { requested: true, resetTokenForDev: rawToken };
}

export async function resetPassword(input: { token: string; newPassword: string }): Promise<void> {
  const tokenHash = hashToken(input.token);
  const record = await db.orm.public.PasswordResetToken.where({ tokenHash })
    .include("user")
    .first();

  if (!record || record.usedAt !== null || record.expiresAt <= new Date() || !record.user) {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Reset token is invalid or expired");
  }

  const passwordHash = await hashPassword(input.newPassword);
  const now = new Date();

  await db.orm.public.User.where({ id: record.userId }).updateFirst({ passwordHash });
  await db.orm.public.PasswordResetToken.where({ id: record.id }).updateFirst({ usedAt: now });

  await db.orm.public.Session.where({ userId: record.userId }).updateAndCount({ revokedAt: now });

  await recordAuditLog({
    tenantId: record.user.tenantId,
    actorId: record.userId,
    action: "AUTH_PASSWORD_RESET_COMPLETED",
    entityType: "User",
    entityId: record.userId,
  });
}
