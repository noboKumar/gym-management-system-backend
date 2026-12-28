import { z } from "zod";

export const createClassSchema = z.object({
  trainerId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM 24h format"),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM 24h format"),
  capacity: z.number().int().min(1).max(200),
  room: z.string().trim().max(80).optional(),
});

export const createSessionSchema = z.object({
  gymClassId: z.string().uuid("Invalid class ID"),
  sessionDate: z.coerce.date(),
});

export const bookClassSchema = z.object({
  memberId: z.string().uuid().optional(),
});

export const idParamSchema = z.object({
  id: z.string().uuid("Invalid ID"),
});
