import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { AttendanceMethod, AttendanceState, UserRole } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { buildPaginationMeta, type PaginationParams } from "../../common/utils/pagination.js";
import { db } from "../../config/database.js";
import { getMemberAttendanceEligibility } from "../memberships/memberships.service.js";
import { verifyTerminalKey } from "../scanner-terminals/scanner-terminals.service.js";

function computeDurationMinutes(checkInAt: Date, checkOutAt: Date): number {
  return Math.max(0, Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60_000));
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
  input: { memberId?: string; notes?: string },
  method: AttendanceMethod,
  scannerTerminalId?: string | null,
  ipAddress?: string | null
) {
  const memberId = await resolveTargetMemberId(tenantId, actor, input.memberId);

  const settings = await db.orm.public.GymSettings.where({ tenantId }).first();
  const cooldownSec = settings?.attendanceCooldownSec ?? 5;

  return db.transaction(async (tx) => {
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
  input: { qrToken: string; notes?: string },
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

  return db.transaction(async (tx) => {
    const active = await tx.orm.public.AttendanceSession.where({
      tenantId,
      memberId: card.memberId,
      state: "INSIDE_GYM",
    }).first();

    if (active) {
      if (cooldownSec > 0) {
        const elapsedSec = (Date.now() - active.checkInAt.getTime()) / 1000;
        if (elapsedSec < cooldownSec) {
          throw new AppError(
            429,
            ERROR_CODES.RATE_LIMITED,
            `Duplicate QR scan ignored. Please wait ${Math.ceil(cooldownSec - elapsedSec)}s`
          );
        }
      }

      const now = new Date();
      const durationMinutes = computeDurationMinutes(active.checkInAt, now);
      const updated = await tx.orm.public.AttendanceSession.where({ id: active.id }).updateFirst({
        state: "CHECKED_OUT",
        checkOutAt: now,
        checkOutMethod: "QR_SCANNER",
        durationMinutes,
      });

      return { action: "CHECK_OUT" as const, session: updated!, reason: null };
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

      return { action: "REJECTED" as const, session: rejected, reason: eligibility.reason };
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

    return { action: "CHECK_IN" as const, session, reason: null };
  });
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
  const all = await db.orm.public.AttendanceSession.where({ tenantId })
    .include("member")
    .include("scannerTerminal")
    .all();

  const filtered = all.filter((s) => {
    if (params.state && s.state !== params.state) return false;
    if (params.method && s.checkInMethod !== params.method) return false;
    if (params.memberId && s.memberId !== params.memberId) return false;
    if (params.date) {
      const isoDay = s.checkInAt.toISOString().slice(0, 10);
      if (isoDay !== params.date) return false;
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
