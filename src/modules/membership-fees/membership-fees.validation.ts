import { z } from "zod";

export const memberIdParamSchema = z.object({
  memberId: z.string().uuid(),
});

export const paymentIdParamSchema = z.object({
  paymentId: z.string().uuid(),
});

export const listMembershipFeesQuerySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional(),
  search: z.string().trim().max(100).optional(),
  membershipStatus: z
    .enum(["ALL", "ACTIVE", "FROZEN", "EXPIRED", "PENDING", "SUSPENDED"])
    .optional()
    .default("ALL"),
  monthlyPaymentStatus: z
    .enum(["ALL", "PAID", "PARTIAL", "DUE", "OVERDUE"])
    .optional()
    .default("ALL"),
  sort: z.enum(["newest", "oldest", "name"]).optional().default("newest"),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(10),
});

export const renewAndPaySchema = z.object({
  planId: z.string().uuid(),
  startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  includeRegistrationFee: z.boolean().optional().default(false),
  discountBdt: z.number().min(0).max(1_000_000).optional().default(0),
  amountReceivedBdt: z.number().min(0).max(5_000_000),
  paymentMethod: z.enum(["CASH", "BKASH", "NAGAD", "ROCKET", "BANK_TRANSFER", "CARD"]),
  transactionRef: z.string().trim().max(120).optional(),
  senderMobile: z.string().trim().max(25).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const freezeMemberSchema = z.object({
  reason: z.string().trim().max(300).optional(),
  frozenUntil: z.string().datetime().optional(),
});

export const unfreezeMemberSchema = z.object({
  notes: z.string().trim().max(300).optional(),
});
