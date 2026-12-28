import { z } from "zod";
import { isValidBDPhone } from "../../common/utils/bd-phone.js";

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Email or mobile number is required"),
  password: z.string().min(1, "Password is required"),
  tenantSlug: z.string().trim().min(1).optional(),
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name is required").max(120),
    email: z.string().trim().email("Invalid email address").optional(),
    phone: z
      .string()
      .trim()
      .refine((v) => isValidBDPhone(v), "Invalid Bangladeshi mobile number")
      .optional(),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    tenantSlug: z.string().trim().min(1).optional(),
  })
  .refine((data) => Boolean(data.email || data.phone), {
    message: "Either email or mobile number is required",
    path: ["email"],
  });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(128),
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(3, "Email or mobile number is required"),
  tenantSlug: z.string().trim().min(1).optional(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Reset token is required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(128),
});
