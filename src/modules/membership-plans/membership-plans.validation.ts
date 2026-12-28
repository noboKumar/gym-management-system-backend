import { z } from "zod";

export const createMembershipPlanSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/),
  description: z.string().trim().max(500).optional(),
  durationType: z.enum([
    "DAILY",
    "WEEKLY",
    "MONTHLY",
    "QUARTERLY",
    "HALF_YEARLY",
    "YEARLY",
    "CUSTOM",
  ]),
  durationDays: z.number().int().min(1).max(3650),
  priceBdt: z.number().nonnegative(),
  registrationFeeBdt: z.number().nonnegative().default(0),
  features: z.array(z.string().trim().min(1)).default([]),
  isPopular: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const updateMembershipPlanSchema = createMembershipPlanSchema.partial();

export const planIdParamSchema = z.object({
  id: z.string().uuid("Invalid plan ID"),
});
