import { z } from "zod";

export const createProductSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(150),
  category: z.string().trim().min(2).max(80),
  unitPriceBdt: z.number().positive(),
  costPriceBdt: z.number().nonnegative().default(0),
  stockQty: z.number().int().nonnegative().default(0),
  lowStockThreshold: z.number().int().nonnegative().default(5),
});

export const recordMovementSchema = z.object({
  type: z.enum(["PURCHASE", "SALE", "ADJUSTMENT"]),
  quantity: z.number().int().positive(),
  unitPriceBdt: z.number().nonnegative().optional(),
  memberId: z.string().uuid().optional(),
  paymentMethod: z
    .enum(["CASH", "BKASH", "NAGAD", "ROCKET", "BANK_TRANSFER", "CARD", "OTHER"])
    .default("CASH"),
  notes: z.string().trim().max(500).optional(),
});

export const productIdParamSchema = z.object({
  id: z.string().uuid("Invalid product ID"),
});
