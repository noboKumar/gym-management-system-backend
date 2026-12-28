import { z } from "zod";
import { isValidBDPhone } from "../../common/utils/bd-phone.js";

export const createPaymentSchema = z.object({
  memberId: z.string().uuid().optional(),
  membershipId: z.string().uuid().optional(),
  ptEnrollmentId: z.string().uuid().optional(),
  purpose: z.enum(["MEMBERSHIP", "PT", "REGISTRATION", "SUPPLEMENT", "OTHER"]),
  method: z.enum(["CASH", "BKASH", "NAGAD", "ROCKET", "BANK_TRANSFER", "CARD", "OTHER"]),
  amountBdt: z.number().positive(),
  transactionRef: z.string().trim().max(120).optional(),
  senderMobile: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number")
    .optional(),
  verifyImmediately: z.boolean().default(false),
  notes: z.string().trim().max(500).optional(),
});

export const verifyPaymentSchema = z.object({
  decision: z.enum(["VERIFIED", "REJECTED"]),
  notes: z.string().trim().max(500).optional(),
});

export const refundPaymentSchema = z.object({
  amountBdt: z.number().positive(),
  notes: z.string().trim().max(500).optional(),
});

export const paymentIdParamSchema = z.object({
  id: z.string().uuid("Invalid payment ID"),
});
