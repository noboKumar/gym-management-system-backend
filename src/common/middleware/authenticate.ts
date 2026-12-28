import type { NextFunction, Request, Response } from "express";
import { db } from "../../config/database.js";
import { AppError } from "../errors/app-error.js";
import { ERROR_CODES } from "../errors/error-codes.js";
import { hashToken } from "../utils/crypto.js";

export const SESSION_COOKIE_NAME = "ihf_session";

function extractSessionToken(req: Request): string | null {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.length > 0) {
    return cookieToken;
  }

  const authHeader = req.header("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) return bearer;
  }

  return null;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawToken = extractSessionToken(req);
    if (!rawToken) {
      throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Authentication required");
    }

    const tokenHash = hashToken(rawToken);
    const session = await db.orm.public.Session.where({ tokenHash })
      .include("user")
      .include("tenant")
      .first();

    if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
      throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Session is invalid or expired");
    }

    if (!session.tenant || !session.tenant.isActive) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "Tenant account is inactive");
    }

    if (!session.user || session.user.deletedAt !== null || session.user.status !== "ACTIVE") {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "User account is not active");
    }

    const headerTenantId = req.header("x-tenant-id");
    if (
      headerTenantId &&
      headerTenantId !== session.tenantId &&
      session.user.role !== "SUPER_ADMIN"
    ) {
      throw new AppError(403, ERROR_CODES.TENANT_MISMATCH, "Cross-tenant access is forbidden");
    }

    req.auth = {
      userId: session.user.id,
      tenantId: session.tenantId,
      role: session.user.role,
      sessionId: session.id,
      email: session.user.email,
      phone: session.user.phone,
      fullName: session.user.fullName,
    };

    next();
  } catch (err) {
    next(err);
  }
}
