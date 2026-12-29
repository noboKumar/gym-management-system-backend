import { z } from "zod";

export const applicationIdParamSchema = z.object({
  id: z.string().uuid("Invalid application ID"),
});

export const listApplicationsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  sort: z.enum(["latest", "oldest"]).default("latest"),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const approveApplicationSchema = z.object({
  planId: z.string().uuid().optional(),
  startDate: z.coerce.date().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const rejectApplicationSchema = z.object({
  rejectionReason: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(500).optional(),
});
