import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../errors/app-error.js";
import { ERROR_CODES } from "../errors/error-codes.js";

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const validated: { body?: unknown; query?: unknown; params?: unknown } = {};
    const details: Array<{ field: string; message: string; code?: string }> = [];

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: `params.${issue.path.join(".")}`,
            message: issue.message,
            code: issue.code,
          });
        }
      } else {
        validated.params = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: `query.${issue.path.join(".")}`,
            message: issue.message,
            code: issue.code,
          });
        }
      } else {
        validated.query = result.data;
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.join(".") || "body",
            message: issue.message,
            code: issue.code,
          });
        }
      } else {
        validated.body = result.data;
        req.body = result.data;
      }
    }

    if (details.length > 0) {
      next(new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Invalid request data", details));
      return;
    }

    req.validated = validated;
    next();
  };
}
