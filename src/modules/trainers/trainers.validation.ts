import { z } from "zod";
import { isValidBDPhone } from "../../common/utils/bd-phone.js";

export const createTrainerSchema = z.object({
  userId: z.string().uuid().optional(),
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number"),
  email: z.string().trim().email().optional(),
  password: z.string().min(8).max(128).optional(),
  photoUrl: z.string().trim().url().optional(),
  specializations: z.array(z.string().trim().min(1)).default([]),
  bio: z.string().trim().max(1000).optional(),
  availabilityJson: z.record(z.string(), z.unknown()).optional(),
  compensationModel: z.enum(["SALARY", "PER_SESSION", "COMMISSION", "HYBRID"]).default("SALARY"),
  baseSalaryBdt: z.number().nonnegative().default(0),
  perSessionRateBdt: z.number().nonnegative().default(0),
  commissionPercent: z.number().min(0).max(100).default(0),
  status: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE"]).default("ACTIVE"),
});

export const updateTrainerSchema = createTrainerSchema.partial();

export const trainerIdParamSchema = z.object({
  id: z.string().uuid("Invalid trainer ID"),
});
