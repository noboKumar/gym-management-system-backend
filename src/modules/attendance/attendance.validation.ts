import { z } from "zod";

export const checkInOutSchema = z.object({
  memberId: z.string().uuid().optional(),
  notes: z.string().trim().max(500).optional(),
  adminPassword: z.string().min(1).max(128).optional(),
});

export const lookupMemberQuerySchema = z.object({
  q: z.string().trim().min(1, "Search query is required").max(100),
});

export const analyticsQuerySchema = z.object({
  range: z.enum(["today", "yesterday", "7d", "30d"]).optional().default("today"),
});

export const qrScanSchema = z.object({
  qrToken: z.string().trim().min(10, "QR token is required"),
  confirmCheckout: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const verifyAdminExitSchema = z.object({
  password: z.string().min(1, "Password is required").max(128),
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
