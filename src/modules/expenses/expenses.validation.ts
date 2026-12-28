import { z } from "zod";

export const createExpenseSchema = z.object({
  category: z.enum([
    "RENT",
    "ELECTRICITY",
    "WATER",
    "SALARIES",
    "TRAINER_PAYOUTS",
    "EQUIPMENT",
    "MAINTENANCE",
    "CLEANING",
    "SUPPLEMENTS",
    "OTHER",
  ]),
  title: z.string().trim().min(2).max(150),
  amountBdt: z.number().positive(),
  method: z
    .enum(["CASH", "BKASH", "NAGAD", "ROCKET", "BANK_TRANSFER", "CARD", "OTHER"])
    .default("CASH"),
  expenseDate: z.coerce.date().default(() => new Date()),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const updateExpenseSchema = createExpenseSchema.partial();

export const expenseIdParamSchema = z.object({
  id: z.string().uuid("Invalid expense ID"),
});
