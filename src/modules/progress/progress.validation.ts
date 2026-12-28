import { z } from "zod";

export const createProgressSchema = z.object({
  memberId: z.string().uuid().optional(),
  recordedAt: z.coerce.date().default(() => new Date()),
  weightKg: z.number().positive().max(400).optional(),
  waistCm: z.number().positive().max(300).optional(),
  chestCm: z.number().positive().max(300).optional(),
  armsCm: z.number().positive().max(150).optional(),
  hipsCm: z.number().positive().max(300).optional(),
  strengthNotes: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(1000).optional(),
  photoUrl: z.string().trim().url().optional(),
});

export const memberIdParamSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
});
