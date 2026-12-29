import { z } from "zod";
import { isValidBDPhone } from "../../common/utils/bd-phone.js";

export const createMemberSchema = z.object({
  userId: z.string().uuid().optional(),
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number"),
  email: z.string().trim().email().optional(),
  photoUrl: z.string().trim().url().optional(),
  gender: z.string().trim().max(24).optional(),
  dateOfBirth: z.coerce.date().optional(),
  address: z.string().trim().max(300).optional(),
  emergencyContactName: z.string().trim().max(120).optional(),
  emergencyContactPhone: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid emergency contact mobile number")
    .optional(),
  assignedTrainerId: z.string().uuid().optional(),
  notes: z.string().trim().max(1000).optional(),
  autoApprove: z.boolean().default(true),
});

export const updateMemberSchema = createMemberSchema
  .omit({ autoApprove: true })
  .partial();

export const memberIdParamSchema = z.object({
  id: z.string().uuid("Invalid member ID"),
});

export const createJoinRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number"),
  email: z.string().trim().email().optional(),
  planId: z.string().uuid().optional(),
  preferredStartDate: z.coerce.date().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const reviewJoinRequestSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  notes: z.string().trim().max(500).optional(),
});

export const walkInRegistrationSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number"),
  email: z.string().trim().email().optional(),
  gender: z.string().trim().max(24).optional(),
  dateOfBirth: z.coerce.date().optional(),
  address: z.string().trim().max(300).optional(),
  emergencyContactName: z.string().trim().max(120).optional(),
  emergencyContactPhone: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid emergency contact mobile number")
    .optional(),
  planId: z.string().uuid("Membership plan is required"),
  startDate: z.coerce.date().default(() => new Date()),
  discountBdt: z.number().nonnegative().default(0),
  includeRegistrationFee: z.boolean().default(true),
  initialPaymentBdt: z.number().nonnegative().default(0),
  paymentMethod: z
    .enum(["CASH", "BKASH", "NAGAD", "ROCKET", "BANK_TRANSFER", "CARD", "OTHER"])
    .default("CASH"),
  transactionRef: z.string().trim().max(120).optional(),
  senderMobile: z
    .string()
    .trim()
    .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number")
    .optional(),
  verifyPaymentImmediately: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional(),
});
