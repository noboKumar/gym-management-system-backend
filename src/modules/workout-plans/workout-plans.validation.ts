import { z } from "zod";

const exerciseSchema = z.object({
  sortOrder: z.number().int().min(0).default(0),
  name: z.string().trim().min(1).max(200),
  muscleGroup: z.string().trim().max(100).optional(),
  sets: z.number().int().min(1).max(50).optional(),
  reps: z.string().trim().max(50).optional(),
  targetWeight: z.string().trim().max(50).optional(),
  restInterval: z.string().trim().max(50).optional(),
  tempo: z.string().trim().max(50).optional(),
  instructions: z.string().trim().max(1000).optional(),
  demoMediaUrl: z.string().trim().url().optional(),
});

const workoutDaySchema = z.object({
  dayNumber: z.number().int().min(1).max(14),
  title: z.string().trim().min(1).max(150),
  isRestDay: z.boolean().default(false),
  notes: z.string().trim().max(500).optional(),
  exercises: z.array(exerciseSchema).default([]),
});

export const createWorkoutPlanSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
  trainerId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(200),
  language: z.enum(["EN", "BN", "MIXED"]).default("EN"),
  goal: z.string().trim().max(300).optional(),
  warmUp: z.string().trim().max(1000).optional(),
  coolDown: z.string().trim().max(1000).optional(),
  trainerNotes: z.string().trim().max(2000).optional(),
  parentPlanId: z.string().uuid().optional(),
  days: z.array(workoutDaySchema).default([]),
});

export const updateWorkoutPlanSchema = createWorkoutPlanSchema
  .omit({ memberId: true, trainerId: true, parentPlanId: true })
  .partial();

export const logWorkoutCompletionSchema = z.object({
  workoutExerciseId: z.string().uuid().optional(),
  completedDate: z.coerce.date().default(() => new Date()),
  completedSets: z.number().int().min(1).max(50).optional(),
  actualWeight: z.string().trim().max(50).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const memberIdParamSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
});

export const planIdParamSchema = z.object({
  id: z.string().uuid("Invalid workout plan ID"),
});
