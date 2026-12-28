import type { Request, Response } from "express";
import { ERROR_CODES } from "../errors/error-codes.js";
import { sendError } from "../utils/response.js";

export function notFoundHandler(req: Request, res: Response): Response {
  return sendError(res, 404, ERROR_CODES.NOT_FOUND, `Route ${req.method} ${req.originalUrl} not found`);
}
