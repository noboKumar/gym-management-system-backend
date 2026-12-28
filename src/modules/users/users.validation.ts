import { z } from "zod";
import { isValidBDPhone } from "../../common/utils/bd-phone.js";

export const createUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().optional(),
    phone: z
      .string()
      .trim()
      .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number")
      .optional(),
    password: z.string().min(8).max(128),
    role: z.enum(["ADMIN", "TRAINER", "MEMBER", "USER"]),
  })
  .refine((d) => Boolean(d.email || d.phone), {
    message: "Either email or mobile number is required",
    path: ["email"],
  });

export const updateUserStatusSchema = z.object({
  status: z.enum(["ACTIVE", "PENDING", "SUSPENDED", "INACTIVE"]),
});

export const userIdParamSchema = z.object({
  id: z.string().uuid("Invalid user ID"),
});
