import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import { auth, ensureGymUserForAuthUser } from "../../config/better-auth.js";
import { db } from "../../config/database.js";
import { AppError } from "../errors/app-error.js";
import { ERROR_CODES } from "../errors/error-codes.js";

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const sessionData = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!sessionData?.user || !sessionData?.session) {
      throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Authentication required");
    }

    let gymUser = await db.orm.public.User.where({
      authUserId: sessionData.user.id,
    })
      .include("tenant")
      .first();

    if (!gymUser) {
      const created = await ensureGymUserForAuthUser({
        id: sessionData.user.id,
        email: sessionData.user.email,
        name: sessionData.user.name,
      });
      if (created) {
        gymUser = await db.orm.public.User.where({ id: created.id })
          .include("tenant")
          .first();
      }
    }

    if (!gymUser || gymUser.deletedAt !== null || gymUser.status !== "ACTIVE") {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "User account is not active");
    }

    if (!gymUser.tenant || !gymUser.tenant.isActive) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "Tenant account is inactive");
    }

    const headerTenantId = req.header("x-tenant-id");
    if (
      headerTenantId &&
      headerTenantId !== gymUser.tenantId &&
      gymUser.role !== "SUPER_ADMIN"
    ) {
      throw new AppError(403, ERROR_CODES.TENANT_MISMATCH, "Cross-tenant access is forbidden");
    }

    req.auth = {
      userId: gymUser.id,
      tenantId: gymUser.tenantId,
      role: gymUser.role,
      sessionId: sessionData.session.id,
      email: gymUser.email,
      phone: gymUser.phone,
      fullName: gymUser.fullName,
    };

    next();
  } catch (err) {
    next(err);
  }
}
