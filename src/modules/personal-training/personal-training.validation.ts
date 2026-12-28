import { z } from "zod";

export const createPtPackageSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  durationDays: z.number().int().min(1).max(365),
  sessionsPerWeek: z.number().int().min(1).max(14),
  totalSessions: z.number().int().min(1).max(500),
  priceBdt: z.number().positive(),
  isActive: z.boolean().default(true),
});

export const updatePtPackageSchema = createPtPackageSchema.partial();

export const createPtEnrollmentSchema = z.object({
  memberId: z.string().uuid().optional(),
  packageId: z.string().uuid("Invalid PT package ID"),
  trainerId: z.string().uuid().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const assignTrainerSchema = z.object({
  trainerId: z.string().uuid("Invalid trainer ID"),
});

export const idParamSchema = z.object({
  id: z.string().uuid("Invalid ID"),
});
