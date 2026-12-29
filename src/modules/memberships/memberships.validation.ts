import { z } from "zod";

export const createMembershipSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
  planId: z.string().uuid("Invalid plan ID"),
  startDate: z.coerce.date().default(() => new Date()),
  discountBdt: z.number().nonnegative().default(0),
  includeRegistrationFee: z.boolean().default(false),
  activateImmediately: z.boolean().default(false),
  notes: z.string().trim().max(500).optional(),
});

export const renewMembershipSchema = z.object({
  planId: z.string().uuid("Invalid plan ID").optional(),
  startDate: z.coerce.date().optional(),
  discountBdt: z.number().nonnegative().default(0),
  initialPaymentBdt: z.number().nonnegative().default(0),
  paymentMethod: z
    .enum(["CASH", "BKASH", "NAGAD", "ROCKET", "BANK_TRANSFER", "CARD", "OTHER"])
    .default("CASH"),
  transactionRef: z.string().trim().max(120).optional(),
  senderMobile: z.string().trim().max(20).optional(),
  verifyPaymentImmediately: z.boolean().default(true),
  activateImmediately: z.boolean().default(true),
  notes: z.string().trim().max(500).optional(),
});

export const freezeMembershipSchema = z.object({
  frozenUntil: z.coerce.date().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const membershipIdParamSchema = z.object({
  id: z.string().uuid("Invalid membership ID"),
});
