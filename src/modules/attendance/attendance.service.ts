import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { AttendanceMethod, AttendanceState, UserRole } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { toNumber } from "../../common/utils/money.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { auth } from "../../config/better-auth.js";
import { db, pgPool } from "../../config/database.js";
import { getMemberAttendanceEligibility } from "../memberships/memberships.service.js";
import { verifyTerminalKey } from "../scanner-terminals/scanner-terminals.service.js";

function computeDurationMinutes(checkInAt: Date, checkOutAt: Date): number {
  return Math.max(0, Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60_000));
}

function getTimezoneDateKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getTimezoneOffsetMs(date: Date, timeZone: string): number {
  const utcStr = date.toLocaleString("en-US", { timeZone: "UTC" });
  const tzStr = date.toLocaleString("en-US", { timeZone });
  return new Date(tzStr).getTime() - new Date(utcStr).getTime();
}

function getDayBoundsUtc(dateKey: string, timeZone: string): { start: Date; end: Date } {
  const approxStart = new Date(`${dateKey}T00:00:00.000Z`);
  const offsetMs = getTimezoneOffsetMs(approxStart, timeZone);
  const start = new Date(approxStart.getTime() - offsetMs);
  const end = new Date(start.getTime() + 86_400_000);
  return { start, end };
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = new Date(`${dateKey}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

async function verifyAdminPassword(tenantId: string, userId: string, password?: string): Promise<void> {
  if (!password) {
    throw new AppError(
      400,
      ERROR_CODES.VALIDATION_ERROR,
      "Admin password confirmation is required for manual check-in"
    );
  }

  const userRes = await pgPool.query<{ authUserId: string | null }>(
    `SELECT "authUserId" FROM "public"."users" WHERE "id" = $1 AND "tenantId" = $2 AND "deletedAt" IS NULL`,
    [userId, tenantId]
  );
  const authUserId = userRes.rows[0]?.authUserId;
  if (!authUserId) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Admin authentication record not found");
  }

  const acctRes = await pgPool.query<{ password: string | null }>(
    `SELECT "password" FROM "public"."account" WHERE "userId" = $1 AND "providerId" = 'credential' LIMIT 1`,
    [authUserId]
  );
  const passwordHash = acctRes.rows[0]?.password;
  if (!passwordHash) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Password credential not found for this admin");
  }

  const ctx = await auth.$context;
  const isValid = await ctx.password.verify({ hash: passwordHash, password });
  if (!isValid) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Incorrect admin password");
  }
}

const kioskExitAttempts = new Map<string, { count: number; resetAt: number }>();
const KIOSK_EXIT_MAX_ATTEMPTS = 5;
const KIOSK_EXIT_WINDOW_MS = 15 * 60_000;

export async function verifyKioskExitPassword(
  tenantId: string,
  userId: string,
  role: UserRole,
  password: string,
  ipAddress?: string | null
): Promise<{ verified: true }> {
  if (role !== "ADMIN" && role !== "SUPER_ADMIN") {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, "Only administrators can exit kiosk mode");
  }

  const now = Date.now();
  const key = `${tenantId}:${userId}`;
  const entry = kioskExitAttempts.get(key);
  if (entry && now < entry.resetAt && entry.count >= KIOSK_EXIT_MAX_ATTEMPTS) {
    throw new AppError(
      429,
      ERROR_CODES.RATE_LIMITED,
      "Too many failed password attempts. Please wait 15 minutes and try again."
    );
  }

  try {
    await verifyAdminPassword(tenantId, userId, password);
    kioskExitAttempts.delete(key);
    await recordAuditLog({
      tenantId,
      actorId: userId,
      action: "ATTENDANCE_KIOSK_EXIT_VERIFIED",
      entityType: "User",
      entityId: userId,
      ipAddress,
    });
    return { verified: true };
  } catch (err) {
    const cur = kioskExitAttempts.get(key);
    if (!cur || now >= cur.resetAt) {
      kioskExitAttempts.set(key, { count: 1, resetAt: now + KIOSK_EXIT_WINDOW_MS });
    } else {
      cur.count += 1;
    }
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Invalid administrator credentials");
  }
}

async function checkPostCheckoutCooldown(
  tenantId: string,
  memberId: string,
  minCheckInCooldownMinutes: number,
  now: Date
): Promise<
  | { active: false }
  | { active: true; lastCheckOutAt: string; remainingMinutes: number }
> {
  if (minCheckInCooldownMinutes <= 0) {
    return { active: false };
  }

  const res = await pgPool.query<{ checkOutAt: Date | null }>(
    `
    SELECT "checkOutAt"
    FROM "public"."attendance_sessions"
    WHERE "tenantId" = $1
      AND "memberId" = $2
      AND "state" = 'CHECKED_OUT'
      AND "checkOutAt" IS NOT NULL
    ORDER BY "checkOutAt" DESC
    LIMIT 1
    `,
    [tenantId, memberId]
  );

  const lastOut = res.rows[0]?.checkOutAt;
  if (!lastOut) {
    return { active: false };
  }

  const elapsedMs = now.getTime() - lastOut.getTime();
  const cooldownMs = minCheckInCooldownMinutes * 60_000;
  if (elapsedMs < cooldownMs) {
    const remainingMinutes = Math.max(
      1,
      Math.ceil((cooldownMs - elapsedMs) / 60_000)
    );
    return {
      active: true,
      lastCheckOutAt: lastOut.toISOString(),
      remainingMinutes,
    };
  }

  return { active: false };
}

async function resolveTargetMemberId(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  requestedMemberId?: string
): Promise<string> {
  if (actor.role === "MEMBER") {
    const member = await db.orm.public.Member.where({
      userId: actor.userId,
      tenantId,
    }).first();
    if (!member || member.deletedAt !== null) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
    }
    if (requestedMemberId && requestedMemberId !== member.id) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only check in for yourself");
    }
    return member.id;
  }

  if (!requestedMemberId) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "memberId is required");
  }
  return requestedMemberId;
}

export async function checkIn(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  input: { memberId?: string; notes?: string; adminPassword?: string },
  method: AttendanceMethod,
  scannerTerminalId?: string | null,
  ipAddress?: string | null
) {
  if (actor.role !== "MEMBER") {
    await verifyAdminPassword(tenantId, actor.userId, input.adminPassword);
  }

  const memberId = await resolveTargetMemberId(tenantId, actor, input.memberId);

  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const cooldownSec = settings?.attendanceCooldownSec ?? 5;
  const minCheckInCooldownMinutes = settings?.minCheckInCooldownMinutes ?? 120;

  try {
    return await db.transaction(async (tx) => {
      const active = await tx.orm.public.AttendanceSession.where({
        tenantId,
        memberId,
        state: "INSIDE_GYM",
      }).first();

      if (active) {
        throw new AppError(
          409,
          ERROR_CODES.CONFLICT,
          "Member already has an active check-in session"
        );
      }

      const now = new Date();
      const postCheckoutCooldown = await checkPostCheckoutCooldown(
        tenantId,
        memberId,
        minCheckInCooldownMinutes,
        now
      );
      if (postCheckoutCooldown.active) {
        throw new AppError(
          429,
          ERROR_CODES.RATE_LIMITED,
          `Already checked out. You can check in again after your 2-hour cooldown (${postCheckoutCooldown.remainingMinutes} min remaining).`
        );
      }

      // Cooldown check against most recent session
      const recentSessions = await tx.orm.public.AttendanceSession.where({
        tenantId,
        memberId,
      }).all();
      const latest = recentSessions.sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
      )[0];
      if (latest && cooldownSec > 0) {
        const refTime = latest.checkOutAt ?? latest.checkInAt;
        const elapsedSec = (Date.now() - refTime.getTime()) / 1000;
        if (elapsedSec < cooldownSec) {
          throw new AppError(
            429,
            ERROR_CODES.RATE_LIMITED,
            `Duplicate attendance request. Please wait ${Math.ceil(cooldownSec - elapsedSec)}s`
          );
        }
      }

      const eligibility = await getMemberAttendanceEligibility(tenantId, memberId);
      if (!eligibility.eligible) {
        const rejected = await tx.orm.public.AttendanceSession.create({
          tenantId,
          memberId,
          membershipId: eligibility.membershipId,
          scannerTerminalId: scannerTerminalId ?? null,
          state: "REJECTED",
          checkInMethod: method,
          rejectionReason: eligibility.reason,
          recordedById: actor.userId,
          notes: input.notes ?? null,
        });

        return { action: "REJECTED" as const, session: rejected, reason: eligibility.reason };
      }

      const session = await tx.orm.public.AttendanceSession.create({
        tenantId,
        memberId,
        membershipId: eligibility.membershipId,
        scannerTerminalId: scannerTerminalId ?? null,
        state: "INSIDE_GYM",
        checkInMethod: method,
        recordedById: actor.userId,
        notes: input.notes ?? null,
      });

      await recordAuditLog({
        tenantId,
        actorId: actor.userId,
        action: "ATTENDANCE_CHECK_IN",
        entityType: "AttendanceSession",
        entityId: session.id,
        metadata: { memberId, method },
        ipAddress,
      });

      return { action: "CHECK_IN" as const, session, reason: null };
    });
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      "code" in err &&
      (err as { code?: string }).code === "23505"
    ) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        "Member already has an active check-in session"
      );
    }
    throw err;
  }
}

export async function checkOut(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  input: { memberId?: string; notes?: string },
  method: AttendanceMethod,
  scannerTerminalId?: string | null,
  ipAddress?: string | null
) {
  const memberId = await resolveTargetMemberId(tenantId, actor, input.memberId);

  return db.transaction(async (tx) => {
    const active = await tx.orm.public.AttendanceSession.where({
      tenantId,
      memberId,
      state: "INSIDE_GYM",
    }).first();

    if (!active) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "No active check-in session found");
    }

    const now = new Date();
    const durationMinutes = computeDurationMinutes(active.checkInAt, now);

    const updated = await tx.orm.public.AttendanceSession.where({ id: active.id }).updateFirst({
      state: "CHECKED_OUT",
      checkOutAt: now,
      checkOutMethod: method,
      durationMinutes,
      ...(scannerTerminalId && !active.scannerTerminalId ? { scannerTerminalId } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
    });

    await recordAuditLog({
      tenantId,
      actorId: actor.userId,
      action: "ATTENDANCE_CHECK_OUT",
      entityType: "AttendanceSession",
      entityId: active.id,
      metadata: { memberId, method, durationMinutes },
      ipAddress,
    });

    return { action: "CHECK_OUT" as const, session: updated! };
  });
}

export async function processQrScan(
  input: { qrToken: string; confirmCheckout?: boolean; notes?: string },
  options: {
    terminalKey?: string;
    actor?: { userId: string; tenantId: string; role: UserRole };
    ipAddress?: string | null;
  }
) {
  let tenantId: string;
  let scannerTerminalId: string | null = null;
  let actorId: string | null = null;

  if (options.terminalKey) {
    const terminal = await verifyTerminalKey(options.terminalKey);
    tenantId = terminal.tenantId;
    scannerTerminalId = terminal.id;
  } else if (options.actor) {
    tenantId = options.actor.tenantId;
    actorId = options.actor.userId;
  } else {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Scanner terminal key or admin session required");
  }

  const card = await db.orm.public.MembershipCard.where({
    qrToken: input.qrToken,
    tenantId,
  }).first();

  if (!card) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Unrecognized QR membership card");
  }
  if (card.status !== "ACTIVE") {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, "Membership card has been revoked");
  }

  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const cooldownSec = settings?.attendanceCooldownSec ?? 5;
  const minCheckoutCooldownMinutes = settings?.minCheckoutCooldownMinutes ?? 10;
  const minCheckInCooldownMinutes = settings?.minCheckInCooldownMinutes ?? 120;
  const member = await db.orm.public.Member.where({
    id: card.memberId,
    tenantId,
  }).first();
  const memberInfo = member
    ? {
        id: member.id,
        memberCode: member.memberCode,
        fullName: member.fullName,
        phone: member.phone,
        photoUrl: member.photoUrl,
        status: member.status,
      }
    : null;

  try {
    return await db.transaction(async (tx) => {
      const active = await tx.orm.public.AttendanceSession.where({
        tenantId,
        memberId: card.memberId,
        state: "INSIDE_GYM",
      }).first();

      if (active) {
        const now = new Date();
        const elapsedMinutes = (now.getTime() - active.checkInAt.getTime()) / 60_000;

        if (elapsedMinutes < minCheckoutCooldownMinutes) {
          const remainingCooldownMinutes = Math.max(
            1,
            Math.ceil(minCheckoutCooldownMinutes - elapsedMinutes)
          );
          const msg = `Already checked in · Checkout available after ${minCheckoutCooldownMinutes} minutes`;
          return {
            action: "DUPLICATE_SCAN_IGNORED" as const,
            statusCode: "DUPLICATE_SCAN_IGNORED" as const,
            session: active,
            reason: msg,
            member: memberInfo,
            elapsedMinutes: Math.floor(elapsedMinutes),
            remainingCooldownMinutes,
            minCheckoutCooldownMinutes,
          };
        }

        // Elapsed >= 10 minutes: automatically check out without confirmation
        const durationMinutes = computeDurationMinutes(active.checkInAt, now);
        const updated = await tx.orm.public.AttendanceSession.where({ id: active.id }).updateFirst({
          state: "CHECKED_OUT",
          checkOutAt: now,
          checkOutMethod: "QR_SCANNER",
          durationMinutes,
        });

        await recordAuditLog({
          tenantId,
          actorId,
          action: "ATTENDANCE_QR_CHECK_OUT",
          entityType: "AttendanceSession",
          entityId: active.id,
          metadata: { memberId: card.memberId, scannerTerminalId, durationMinutes },
          ipAddress: options.ipAddress,
        });

        return {
          action: "CHECK_OUT" as const,
          statusCode: "CHECKED_OUT" as const,
          session: updated!,
          reason: null,
          member: memberInfo,
          minCheckoutCooldownMinutes,
          minCheckInCooldownMinutes,
        };
      }

      const now = new Date();
      const postCheckoutCooldown = await checkPostCheckoutCooldown(
        tenantId,
        card.memberId,
        minCheckInCooldownMinutes,
        now
      );
      if (postCheckoutCooldown.active) {
        return {
          action: "CHECK_IN_COOLDOWN" as const,
          statusCode: "CHECK_IN_COOLDOWN" as const,
          session: null,
          reason: "You can check in again after your 2-hour cooldown.",
          member: memberInfo,
          lastCheckOutAt: postCheckoutCooldown.lastCheckOutAt,
          remainingCooldownMinutes: postCheckoutCooldown.remainingMinutes,
          minCheckInCooldownMinutes,
        };
      }

      const recentSessions = await tx.orm.public.AttendanceSession.where({
        tenantId,
        memberId: card.memberId,
      }).all();
      const latest = recentSessions.sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
      )[0];
      if (latest && cooldownSec > 0) {
        const refTime = latest.checkOutAt ?? latest.checkInAt;
        const elapsedSec = (Date.now() - refTime.getTime()) / 1000;
        if (elapsedSec < cooldownSec) {
          throw new AppError(
            429,
            ERROR_CODES.RATE_LIMITED,
            `Duplicate QR scan ignored. Please wait ${Math.ceil(cooldownSec - elapsedSec)}s`
          );
        }
      }

      const eligibility = await getMemberAttendanceEligibility(tenantId, card.memberId);
      if (!eligibility.eligible) {
        const rejected = await tx.orm.public.AttendanceSession.create({
          tenantId,
          memberId: card.memberId,
          membershipId: eligibility.membershipId,
          scannerTerminalId,
          state: "REJECTED",
          checkInMethod: "QR_SCANNER",
          rejectionReason: eligibility.reason,
          recordedById: actorId,
          notes: input.notes ?? null,
        });

        return {
          action: "REJECTED" as const,
          statusCode: "INELIGIBLE_MEMBER" as const,
          session: rejected,
          reason: eligibility.reason,
          member: memberInfo,
        };
      }

      const session = await tx.orm.public.AttendanceSession.create({
        tenantId,
        memberId: card.memberId,
        membershipId: eligibility.membershipId,
        scannerTerminalId,
        state: "INSIDE_GYM",
        checkInMethod: "QR_SCANNER",
        recordedById: actorId,
        notes: input.notes ?? null,
      });

      await recordAuditLog({
        tenantId,
        actorId,
        action: "ATTENDANCE_QR_CHECK_IN",
        entityType: "AttendanceSession",
        entityId: session.id,
        metadata: { memberId: card.memberId, scannerTerminalId },
        ipAddress: options.ipAddress,
      });

      return {
        action: "CHECK_IN" as const,
        statusCode: "CHECKED_IN" as const,
        session,
        reason: null,
        member: memberInfo,
        minCheckoutCooldownMinutes,
        minCheckInCooldownMinutes,
      };
    });
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      "code" in err &&
      (err as { code?: string }).code === "23505"
    ) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        "Duplicate QR scan ignored. Member is already checked in."
      );
    }
    throw err;
  }
}

export async function listAttendance(
  tenantId: string,
  params: PaginationParams & {
    state?: AttendanceState;
    method?: AttendanceMethod;
    memberId?: string;
    date?: string;
  }
) {
  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const timeZone = settings?.timezone ?? "Asia/Dhaka";
  const targetDateKey =
    params.date === "today" ? getTimezoneDateKey(new Date(), timeZone) : params.date;

  const all = await db.orm.public.AttendanceSession.where({ tenantId })
    .include("member")
    .include("scannerTerminal")
    .all();

  const filtered = all.filter((s) => {
    if (params.state && s.state !== params.state) return false;
    if (params.method && s.checkInMethod !== params.method) return false;
    if (params.memberId && s.memberId !== params.memberId) return false;
    if (targetDateKey) {
      const localDay = getTimezoneDateKey(s.checkInAt, timeZone);
      if (localDay !== targetDateKey) return false;
    }
    if (params.search && s.member) {
      const q = params.search.toLowerCase();
      const match =
        s.member.fullName.toLowerCase().includes(q) ||
        s.member.memberCode.toLowerCase().includes(q) ||
        s.member.phone.includes(q);
      if (!match) return false;
    }
    return true;
  });

  filtered.sort((a, b) =>
    params.sortOrder === "asc"
      ? a.checkInAt.getTime() - b.checkInAt.getTime()
      : b.checkInAt.getTime() - a.checkInAt.getTime()
  );

  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  return {
    items: filtered.slice(start, start + params.limit),
    meta: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getLiveAttendance(tenantId: string) {
  const inside = await db.orm.public.AttendanceSession.where({
    tenantId,
    state: "INSIDE_GYM",
  })
    .include("member")
    .include("scannerTerminal")
    .all();

  return {
    count: inside.length,
    sessions: inside.sort((a, b) => b.checkInAt.getTime() - a.checkInAt.getTime()),
  };
}

export async function getMemberAttendanceSummary(
  tenantId: string,
  memberId: string,
  actor: { userId: string; role: UserRole },
  monthParam?: string
) {
  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own || own.id !== memberId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only view your own attendance");
    }
  }

  const sessions = await db.orm.public.AttendanceSession.where({
    tenantId,
    memberId,
  }).all();

  const targetMonth = monthParam ?? new Date().toISOString().slice(0, 7);
  const validSessions = sessions
    .filter((s) => s.state !== "REJECTED")
    .sort((a, b) => b.checkInAt.getTime() - a.checkInAt.getTime());

  const monthlySessions = validSessions.filter(
    (s) => s.checkInAt.toISOString().slice(0, 7) === targetMonth
  );

  const totalMonthlyMinutes = monthlySessions.reduce(
    (acc, s) => acc + (s.durationMinutes ?? 0),
    0
  );

  const calendarDays = Array.from(
    new Set(monthlySessions.map((s) => s.checkInAt.toISOString().slice(0, 10)))
  );

  const totalDuration = validSessions.reduce(
    (acc, s) => acc + (s.durationMinutes ?? 0),
    0
  );
  const recentSessions = validSessions.slice(0, 60).map((s) => ({
    ...s,
    method: s.checkInMethod ?? null,
  }));
  const activeRaw = validSessions.find((s) => s.state === "INSIDE_GYM") ?? null;

  return {
    month: targetMonth,
    monthlyVisitCount: monthlySessions.length,
    totalMonthlyMinutes,
    calendarDays,
    activeSession: activeRaw
      ? { ...activeRaw, method: activeRaw.checkInMethod ?? null }
      : null,
    history: recentSessions,
    sessions: recentSessions,
    totalVisits: validSessions.length,
    totalDuration,
  };
}

export async function correctAttendance(
  tenantId: string,
  actorId: string,
  sessionId: string,
  input: {
    checkInAt?: Date;
    checkOutAt?: Date | null;
    state?: AttendanceState;
    notes?: string;
  },
  ipAddress?: string | null
) {
  const existing = await db.orm.public.AttendanceSession.where({
    id: sessionId,
    tenantId,
  }).first();
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Attendance session not found");
  }

  const checkInAt = input.checkInAt ?? existing.checkInAt;
  const checkOutAt = input.checkOutAt !== undefined ? input.checkOutAt : existing.checkOutAt;
  const nextState = input.state ?? (checkOutAt ? "CHECKED_OUT" : existing.state);
  const durationMinutes =
    checkOutAt !== null ? computeDurationMinutes(checkInAt, checkOutAt) : null;

  const updated = await db.orm.public.AttendanceSession.where({ id: sessionId }).updateFirst({
    checkInAt,
    checkOutAt,
    state: nextState,
    durationMinutes,
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "ATTENDANCE_CORRECTED",
    entityType: "AttendanceSession",
    entityId: sessionId,
    metadata: {
      previousState: existing.state,
      nextState,
      durationMinutes,
    },
    ipAddress,
  });

  return updated;
}

export async function lookupMembersForAttendance(tenantId: string, q: string) {
  const pattern = `%${q.trim()}%`;
  const membersRes = await pgPool.query<{
    id: string;
    memberCode: string;
    fullName: string;
    phone: string;
    photoUrl: string | null;
    status: string;
  }>(
    `
    SELECT "id", "memberCode", "fullName", "phone", "photoUrl", "status"
    FROM "public"."members"
    WHERE "tenantId" = $1
      AND "approvalStatus" = 'APPROVED'
      AND "deletedAt" IS NULL
      AND (
        "memberCode" ILIKE $2 OR
        "phone" ILIKE $2 OR
        "fullName" ILIKE $2
      )
    ORDER BY "createdAt" DESC
    LIMIT 10
    `,
    [tenantId, pattern]
  );

  if (membersRes.rows.length === 0) return [];

  const memberIds = membersRes.rows.map((m) => m.id);
  const [activeSessionsRes, duesRes] = await Promise.all([
    pgPool.query<{
      id: string;
      memberId: string;
      checkInAt: Date;
      checkInMethod: string;
    }>(
      `
      SELECT "id", "memberId", "checkInAt", "checkInMethod"
      FROM "public"."attendance_sessions"
      WHERE "tenantId" = $1 AND "state" = 'INSIDE_GYM' AND "memberId" = ANY($2::text[])
      `,
      [tenantId, memberIds]
    ),
    pgPool.query<{ memberId: string; totalDue: string }>(
      `
      SELECT "memberId", COALESCE(SUM("dueAmountBdt"), 0)::text AS "totalDue"
      FROM "public"."memberships"
      WHERE "tenantId" = $1 AND "memberId" = ANY($2::text[])
      GROUP BY "memberId"
      `,
      [tenantId, memberIds]
    ),
  ]);

  const activeByMember = new Map(activeSessionsRes.rows.map((s) => [s.memberId, s]));
  const dueByMember = new Map(
    duesRes.rows.map((d) => [d.memberId, toNumber(d.totalDue)])
  );

  return membersRes.rows.map((m) => {
    const active = activeByMember.get(m.id);
    return {
      id: m.id,
      memberCode: m.memberCode,
      fullName: m.fullName,
      phone: m.phone,
      photoUrl: m.photoUrl,
      membershipStatus: m.status,
      outstandingDueBdt: dueByMember.get(m.id) ?? 0,
      activeSession: active
        ? {
            id: active.id,
            checkInAt: active.checkInAt.toISOString(),
            checkInMethod: active.checkInMethod,
          }
        : null,
    };
  });
}

function computePeakSimultaneousOccupancy(
  intervals: Array<{ startMs: number; endMs: number }>
): number {
  if (intervals.length === 0) return 0;
  const events: Array<{ t: number; delta: number }> = [];
  for (const iv of intervals) {
    if (iv.endMs <= iv.startMs) continue;
    events.push({ t: iv.startMs, delta: 1 });
    events.push({ t: iv.endMs, delta: -1 });
  }
  events.sort((a, b) => (a.t === b.t ? a.delta - b.delta : a.t - b.t));
  let cur = 0;
  let peak = 0;
  for (const ev of events) {
    cur += ev.delta;
    if (cur > peak) peak = cur;
  }
  return peak;
}

export async function getAttendanceStats(tenantId: string) {
  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const timeZone = settings?.timezone ?? "Asia/Dhaka";
  const now = new Date();
  const todayKey = getTimezoneDateKey(now, timeZone);
  const { start: todayStart, end: todayEnd } = getDayBoundsUtc(todayKey, timeZone);

  const sessionsRes = await pgPool.query<{
    id: string;
    state: AttendanceState;
    checkInAt: Date;
    checkOutAt: Date | null;
  }>(
    `
    SELECT "id", "state", "checkInAt", "checkOutAt"
    FROM "public"."attendance_sessions"
    WHERE "tenantId" = $1
      AND "state" <> 'REJECTED'
      AND (
        "state" = 'INSIDE_GYM' OR
        ("checkInAt" < $3 AND ("checkOutAt" IS NULL OR "checkOutAt" >= $2))
      )
    `,
    [tenantId, todayStart, todayEnd]
  );

  let currentlyInside = 0;
  let todaysCheckIns = 0;
  let todaysCheckOuts = 0;
  const todayIntervals: Array<{ startMs: number; endMs: number }> = [];
  const startMs = todayStart.getTime();
  const endMs = Math.min(todayEnd.getTime(), now.getTime());

  for (const s of sessionsRes.rows) {
    if (s.state === "INSIDE_GYM") currentlyInside += 1;
    if (s.checkInAt >= todayStart && s.checkInAt < todayEnd) {
      todaysCheckIns += 1;
    }
    if (
      s.state === "CHECKED_OUT" &&
      s.checkOutAt &&
      s.checkOutAt >= todayStart &&
      s.checkOutAt < todayEnd
    ) {
      todaysCheckOuts += 1;
    }

    const sStart = Math.max(startMs, s.checkInAt.getTime());
    const sEnd = Math.min(endMs, (s.checkOutAt ?? now).getTime());
    if (sEnd > sStart) {
      todayIntervals.push({ startMs: sStart, endMs: sEnd });
    }
  }

  return {
    currentlyInside,
    todaysCheckIns,
    todaysCheckOuts,
    peakOccupancy: computePeakSimultaneousOccupancy(todayIntervals),
    date: todayKey,
    timeZone,
  };
}

export async function getAttendanceAnalytics(
  tenantId: string,
  range: "today" | "yesterday" | "7d" | "30d" = "today"
) {
  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const timeZone = settings?.timezone ?? "Asia/Dhaka";
  const now = new Date();
  const todayKey = getTimezoneDateKey(now, timeZone);

  const dayKeys: string[] = [];
  if (range === "today") {
    dayKeys.push(todayKey);
  } else if (range === "yesterday") {
    dayKeys.push(shiftDateKey(todayKey, -1));
  } else {
    const count = range === "7d" ? 7 : 30;
    for (let i = count - 1; i >= 0; i -= 1) {
      dayKeys.push(shiftDateKey(todayKey, -i));
    }
  }

  const firstDayBounds = getDayBoundsUtc(dayKeys[0], timeZone);
  const lastDayBounds = getDayBoundsUtc(dayKeys[dayKeys.length - 1], timeZone);
  const rangeStart = firstDayBounds.start;
  const rangeEnd = lastDayBounds.end;

  const [sessionsRes, todayStats] = await Promise.all([
    pgPool.query<{
      id: string;
      state: AttendanceState;
      checkInAt: Date;
      checkOutAt: Date | null;
    }>(
      `
      SELECT "id", "state", "checkInAt", "checkOutAt"
      FROM "public"."attendance_sessions"
      WHERE "tenantId" = $1
        AND "state" <> 'REJECTED'
        AND "checkInAt" < $3
        AND ("checkOutAt" IS NULL OR "checkOutAt" > $2)
      `,
      [tenantId, rangeStart, rangeEnd]
    ),
    getAttendanceStats(tenantId),
  ]);

  const nowMs = now.getTime();
  const hourOverlapTotals = new Array<number>(24).fill(0);
  const allRangeIntervals: Array<{ startMs: number; endMs: number }> = [];

  for (const dk of dayKeys) {
    const { start: dayStart, end: dayEnd } = getDayBoundsUtc(dk, timeZone);
    const dayStartMs = dayStart.getTime();
    const dayEndMs = Math.min(dayEnd.getTime(), nowMs);

    for (const s of sessionsRes.rows) {
      const sStart = s.checkInAt.getTime();
      const sEnd = (s.checkOutAt ?? now).getTime();
      const clampedStart = Math.max(dayStartMs, sStart);
      const clampedEnd = Math.min(dayEndMs, sEnd);
      if (clampedEnd <= clampedStart) continue;

      if (dk === dayKeys[0] || sStart >= dayStartMs) {
        allRangeIntervals.push({ startMs: clampedStart, endMs: clampedEnd });
      }

      for (let h = 0; h < 24; h += 1) {
        const hStart = dayStartMs + h * 3_600_000;
        const hEnd = hStart + 3_600_000;
        const overlap = Math.min(clampedEnd, hEnd) - Math.max(clampedStart, hStart);
        if (overlap > 0) {
          hourOverlapTotals[h] += overlap;
        }
      }
    }
  }

  const numDays = dayKeys.length;
  const hourly = hourOverlapTotals.map((totalOverlapMs, h) => {
    const avgOccupancy = Number((totalOverlapMs / (3_600_000 * numDays)).toFixed(2));
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      hour: h,
      label: `${pad(h)}:00–${pad((h + 1) % 24)}:00`,
      shortLabel: `${pad(h)}:00`,
      averageOccupancy: avgOccupancy,
    };
  });

  const nonZeroHours = hourly.filter((h) => h.averageOccupancy > 0);
  const busiest = hourly.reduce(
    (best, cur) => (cur.averageOccupancy > best.averageOccupancy ? cur : best),
    hourly[0]
  );
  const averageOccupancy =
    nonZeroHours.length > 0
      ? Number(
          (
            nonZeroHours.reduce((sum, h) => sum + h.averageOccupancy, 0) /
            nonZeroHours.length
          ).toFixed(2)
        )
      : 0;

  return {
    range,
    timeZone,
    occupancyMetric: "average_simultaneous_occupancy" as const,
    todaysTotalCheckIns: todayStats.todaysCheckIns,
    currentPeopleInside: todayStats.currentlyInside,
    peakOccupancy: computePeakSimultaneousOccupancy(allRangeIntervals),
    busiestHour: busiest.averageOccupancy > 0 ? busiest.label : "No activity",
    averageOccupancy,
    hourly,
  };
}
