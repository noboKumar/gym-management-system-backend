import type { Request, Response } from "express";
import { paginationQuerySchema } from "../../common/utils/pagination.js";
import { sendSuccess } from "../../common/utils/response.js";
import * as attendanceService from "./attendance.service.js";

export async function checkIn(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const method = auth.role === "MEMBER" ? "SELF_SERVICE" : "ADMIN_MANUAL";
  const result = await attendanceService.checkIn(
    auth.tenantId,
    { userId: auth.userId, role: auth.role },
    req.body,
    method,
    null,
    req.ip
  );
  sendSuccess(res, result, result.action === "REJECTED" ? 403 : 201);
}

export async function checkOut(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const method = auth.role === "MEMBER" ? "SELF_SERVICE" : "ADMIN_MANUAL";
  const result = await attendanceService.checkOut(
    auth.tenantId,
    { userId: auth.userId, role: auth.role },
    req.body,
    method,
    null,
    req.ip
  );
  sendSuccess(res, result);
}

export async function scan(req: Request, res: Response): Promise<void> {
  const terminalKey = req.header("x-terminal-key");
  const result = await attendanceService.processQrScan(req.body, {
    terminalKey: terminalKey ?? undefined,
    actor: req.auth
      ? { userId: req.auth.userId, tenantId: req.auth.tenantId, role: req.auth.role }
      : undefined,
    ipAddress: req.ip,
  });
  sendSuccess(res, result, result.action === "REJECTED" ? 403 : 200);
}

export async function list(req: Request, res: Response): Promise<void> {
  const pagination = paginationQuerySchema.parse(req.query);
  const state = typeof req.query.state === "string" ? (req.query.state as never) : undefined;
  const method = typeof req.query.method === "string" ? (req.query.method as never) : undefined;
  const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;
  const date = typeof req.query.date === "string" ? req.query.date : undefined;

  const result = await attendanceService.listAttendance(req.auth!.tenantId, {
    ...pagination,
    state,
    method,
    memberId,
    date,
  });
  sendSuccess(res, result.items, 200, result.meta);
}

export async function live(req: Request, res: Response): Promise<void> {
  const data = await attendanceService.getLiveAttendance(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function lookup(req: Request, res: Response): Promise<void> {
  const q = String(req.query.q ?? "");
  const data = await attendanceService.lookupMembersForAttendance(
    req.auth!.tenantId,
    q
  );
  sendSuccess(res, data);
}

export async function stats(req: Request, res: Response): Promise<void> {
  const data = await attendanceService.getAttendanceStats(req.auth!.tenantId);
  sendSuccess(res, data);
}

export async function analytics(req: Request, res: Response): Promise<void> {
  const range =
    typeof req.query.range === "string"
      ? (req.query.range as "today" | "yesterday" | "7d" | "30d")
      : "today";
  const data = await attendanceService.getAttendanceAnalytics(
    req.auth!.tenantId,
    range
  );
  sendSuccess(res, data);
}

export async function memberSummary(req: Request, res: Response): Promise<void> {
  const month = typeof req.query.month === "string" ? req.query.month : undefined;
  const data = await attendanceService.getMemberAttendanceSummary(
    req.auth!.tenantId,
    String(req.params.memberId),
    { userId: req.auth!.userId, role: req.auth!.role },
    month
  );
  sendSuccess(res, data);
}

export async function verifyKioskExit(req: Request, res: Response): Promise<void> {
  const data = await attendanceService.verifyKioskExitPassword(
    req.auth!.tenantId,
    req.auth!.userId,
    req.auth!.role,
    req.body.password,
    req.ip
  );
  sendSuccess(res, data);
}

export async function correct(req: Request, res: Response): Promise<void> {
  const data = await attendanceService.correctAttendance(
    req.auth!.tenantId,
    req.auth!.userId,
    String(req.params.id),
    req.body,
    req.ip
  );
  sendSuccess(res, data);
}
