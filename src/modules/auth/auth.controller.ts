import type { Request, Response } from "express";
import { SESSION_COOKIE_NAME } from "../../common/middleware/authenticate.js";
import { sendSuccess } from "../../common/utils/response.js";
import { env } from "../../config/env.js";
import * as authService from "./auth.service.js";

function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    domain: env.cookieDomain,
    expires: expiresAt,
    path: "/",
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    domain: env.cookieDomain,
    path: "/",
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body, {
    ipAddress: req.ip,
    userAgent: req.header("user-agent") ?? null,
  });
  setSessionCookie(res, result.sessionToken, result.expiresAt);
  sendSuccess(res, { user: result.user, expiresAt: result.expiresAt });
}

export async function register(req: Request, res: Response): Promise<void> {
  const result = await authService.register(req.body, {
    ipAddress: req.ip,
    userAgent: req.header("user-agent") ?? null,
  });
  setSessionCookie(res, result.sessionToken, result.expiresAt);
  sendSuccess(res, { user: result.user, expiresAt: result.expiresAt }, 201);
}

export async function logout(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  await authService.logout(auth.sessionId, auth.tenantId, auth.userId, req.ip);
  clearSessionCookie(res);
  sendSuccess(res, { loggedOut: true });
}

export async function getMe(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const data = await authService.getMe(auth.userId, auth.tenantId);
  sendSuccess(res, data);
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const result = await authService.refreshSession(auth.sessionId, auth.tenantId);
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawToken === "string" && rawToken.length > 0) {
    setSessionCookie(res, rawToken, result.expiresAt);
  }
  sendSuccess(res, result);
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  await authService.changePassword(
    auth.userId,
    auth.tenantId,
    auth.sessionId,
    req.body,
    req.ip
  );
  sendSuccess(res, { passwordChanged: true });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const result = await authService.requestPasswordReset(req.body);
  sendSuccess(res, result);
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  await authService.resetPassword(req.body);
  clearSessionCookie(res);
  sendSuccess(res, { passwordReset: true });
}
