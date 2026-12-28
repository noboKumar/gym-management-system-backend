import { z } from "zod";

export const checkInOutSchema = z.object({
  memberId: z.string().uuid().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const qrScanSchema = z.object({
  qrToken: z.string().trim().min(10, "QR token is required"),
  notes: z.string().trim().max(500).optional(),
});

export const correctAttendanceSchema = z.object({
  checkInAt: z.coerce.date().optional(),
  checkOutAt: z.coerce.date().nullable().optional(),
  state: z.enum(["INSIDE_GYM", "CHECKED_OUT", "REJECTED"]).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const attendanceIdParamSchema = z.object({
  id: z.string().uuid("Invalid attendance session ID"),
});

export const memberParamSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
});
