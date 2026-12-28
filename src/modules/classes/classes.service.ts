import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { UserRole } from "../../common/types/domain.js";
import { db } from "../../config/database.js";

function timesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  return startA < endB && startB < endA;
}

export async function listClasses(tenantId: string) {
  return db.orm.public.GymClass.where({ tenantId, isActive: true })
    .include("trainer")
    .all();
}

export async function createClass(
  tenantId: string,
  input: {
    trainerId?: string;
    title: string;
    description?: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    capacity: number;
    room?: string;
  }
) {
  if (input.startTime >= input.endTime) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "endTime must be after startTime");
  }

  if (input.trainerId) {
    const existingClasses = await db.orm.public.GymClass.where({
      tenantId,
      trainerId: input.trainerId,
      dayOfWeek: input.dayOfWeek,
      isActive: true,
    }).all();

    const conflict = existingClasses.find((c) =>
      timesOverlap(c.startTime, c.endTime, input.startTime, input.endTime)
    );
    if (conflict) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        `Trainer has a scheduling conflict with "${conflict.title}"`
      );
    }
  }

  return db.orm.public.GymClass.create({
    tenantId,
    trainerId: input.trainerId ?? null,
    title: input.title,
    description: input.description ?? null,
    dayOfWeek: input.dayOfWeek,
    startTime: input.startTime,
    endTime: input.endTime,
    capacity: input.capacity,
    room: input.room ?? null,
    isActive: true,
  });
}

export async function createClassSession(
  tenantId: string,
  input: { gymClassId: string; sessionDate: Date }
) {
  const gymClass = await db.orm.public.GymClass.where({
    id: input.gymClassId,
    tenantId,
  }).first();
  if (!gymClass || !gymClass.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Class not found");
  }

  return db.orm.public.ClassSession.create({
    tenantId,
    gymClassId: gymClass.id,
    sessionDate: input.sessionDate,
    status: "SCHEDULED",
  });
}

export async function listClassSessions(tenantId: string) {
  return db.orm.public.ClassSession.where({ tenantId })
    .include("gymClass")
    .include("bookings")
    .all();
}

export async function bookClassSession(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  sessionId: string,
  requestedMemberId?: string
) {
  let memberId = requestedMemberId;
  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own) throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
    memberId = own.id;
  }
  if (!memberId) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "memberId is required");
  }

  const session = await db.orm.public.ClassSession.where({ id: sessionId, tenantId })
    .include("gymClass")
    .first();
  if (!session || session.status !== "SCHEDULED" || !session.gymClass) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Scheduled class session not found");
  }

  const bookings = await db.orm.public.ClassBooking.where({
    classSessionId: sessionId,
    tenantId,
  }).all();

  const existing = bookings.find((b) => b.memberId === memberId && b.status !== "CANCELLED");
  if (existing) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Member already booked this class session");
  }

  const activeCount = bookings.filter((b) => b.status !== "CANCELLED").length;
  if (activeCount >= session.gymClass.capacity) {
    throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Class session is at full capacity");
  }

  return db.orm.public.ClassBooking.create({
    tenantId,
    classSessionId: sessionId,
    memberId,
    status: "BOOKED",
  });
}

export async function cancelBooking(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  bookingId: string
) {
  const booking = await db.orm.public.ClassBooking.where({ id: bookingId, tenantId }).first();
  if (!booking) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Booking not found");
  }

  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own || own.id !== booking.memberId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only cancel your own booking");
    }
  }

  return db.orm.public.ClassBooking.where({ id: bookingId }).updateFirst({
    status: "CANCELLED",
    cancelledAt: new Date(),
  });
}
