import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../errors/app-error.js";
import { ERROR_CODES } from "../errors/error-codes.js";
import { sendError } from "../utils/response.js";

interface PgLikeError {
  code?: string;
  detail?: string;
  constraint?: string;
}

function isPgLikeError(err: unknown): err is PgLikeError {
  return typeof err === "object" && err !== null && "code" in err && typeof (err as PgLikeError).code === "string";
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, requestId: req.requestId }, err.message);
    }
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join(".") || "body",
      message: issue.message,
      code: issue.code,
    }));
    return sendError(res, 400, ERROR_CODES.VALIDATION_ERROR, "Invalid request data", details);
  }

  if (isPgLikeError(err)) {
    if (err.code === "23505") {
      return sendError(res, 409, ERROR_CODES.CONFLICT, "A record with this value already exists");
    }
    if (err.code === "23503") {
      return sendError(res, 400, ERROR_CODES.BAD_REQUEST, "Referenced resource does not exist");
    }
    if (err.code === "22P02") {
      return sendError(res, 400, ERROR_CODES.VALIDATION_ERROR, "Invalid identifier format");
    }
  }

  logger.error({ err, requestId: req.requestId, path: req.originalUrl }, "Unhandled server error");

  const message =
    !env.isProduction && err instanceof Error ? err.message : "An unexpected internal error occurred";
  return sendError(res, 500, ERROR_CODES.INTERNAL_ERROR, message);
}
