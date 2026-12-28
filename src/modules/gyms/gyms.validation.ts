import { z } from "zod";
import { isValidBDPhone } from "../../common/utils/bd-phone.js";

export const updateGymSettingsSchema = z.object({
  gymName: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().max(200).nullable().optional(),
  logoUrl: z.string().trim().url().nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  phone: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number")
    .nullable()
    .optional(),
  email: z.string().trim().email().nullable().optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  defaultLanguage: z.enum(["EN", "BN", "MIXED"]).optional(),
  receiptFooter: z.string().trim().max(500).nullable().optional(),
  gracePeriodDays: z.number().int().min(0).max(60).optional(),
  allowDueCheckIn: z.boolean().optional(),
  attendanceCooldownSec: z.number().int().min(0).max(300).optional(),
  ptEnabled: z.boolean().optional(),
  brandingJson: z.record(z.string(), z.unknown()).nullable().optional(),
});
