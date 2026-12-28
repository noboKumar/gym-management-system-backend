import { z } from "zod";

const foodItemSchema = z.object({
  sortOrder: z.number().int().min(0).default(0),
  name: z.string().trim().min(1).max(200),
  quantity: z.string().trim().min(1).max(50),
  unit: z.string().trim().min(1).max(50),
  calories: z.number().int().nonnegative().optional(),
  proteinGrams: z.number().nonnegative().optional(),
  carbsGrams: z.number().nonnegative().optional(),
  fatGrams: z.number().nonnegative().optional(),
  notes: z.string().trim().max(500).optional(),
});

const mealSchema = z.object({
  sortOrder: z.number().int().min(0).default(0),
  mealName: z.string().trim().min(1).max(150),
  mealTime: z.string().trim().max(50).optional(),
  preparationNotes: z.string().trim().max(1000).optional(),
  items: z.array(foodItemSchema).default([]),
});

export const createDietPlanSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
  trainerId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(200),
  language: z.enum(["EN", "BN", "MIXED"]).default("EN"),
  targetCalories: z.number().int().positive().optional(),
  trainerNotes: z.string().trim().max(2000).optional(),
  parentPlanId: z.string().uuid().optional(),
  meals: z.array(mealSchema).default([]),
});

export const updateDietPlanSchema = createDietPlanSchema
  .omit({ memberId: true, trainerId: true, parentPlanId: true })
  .partial();

export const memberIdParamSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
});

export const planIdParamSchema = z.object({
  id: z.string().uuid("Invalid diet plan ID"),
});
