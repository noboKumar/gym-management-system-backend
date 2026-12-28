import { z } from "zod";

export const createTenantSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens"),
  name: z.string().trim().min(2).max(120),
  domain: z.string().trim().min(3).max(255).optional(),
  gymName: z.string().trim().min(2).max(120).optional(),
  timezone: z.string().trim().default("Asia/Dhaka"),
});
