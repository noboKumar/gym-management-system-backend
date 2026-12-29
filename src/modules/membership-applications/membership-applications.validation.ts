import { z } from "zod";

export const applicationIdParamSchema = z.object({
  id: z.string().uuid("Invalid application ID"),
});

export const listApplicationsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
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
