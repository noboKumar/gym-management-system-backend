import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../types/domain.js";
import { AppError } from "../errors/app-error.js";
import { ERROR_CODES } from "../errors/error-codes.js";

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, "Authentication required"));
      return;
    }

    if (req.auth.role === "SUPER_ADMIN") {
      next();
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(new AppError(403, ERROR_CODES.FORBIDDEN, "You do not have permission to perform this action"));
      return;
    }

    next();
  };
}
