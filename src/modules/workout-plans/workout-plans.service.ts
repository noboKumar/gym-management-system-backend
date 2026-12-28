import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { LanguagePreference, UserRole } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { db } from "../../config/database.js";

async function assertTrainerMemberAccess(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  memberId: string
): Promise<string | null> {
  if (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") {
    return null;
  }

  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({
      userId: actor.userId,
      tenantId,
    }).first();
    if (!trainer) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "Trainer profile not found");
    }

    const member = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
    const pt = await db.orm.public.PtEnrollment.where({
      tenantId,
      memberId,
      trainerId: trainer.id,
    }).first();

    if ((!member || member.assignedTrainerId !== trainer.id) && !pt) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "Member is not assigned to you");
    }
    return trainer.id;
  }

  if (actor.role === "MEMBER") {
    const own = await db.orm.public.Member.where({ userId: actor.userId, tenantId }).first();
    if (!own || own.id !== memberId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only view your own workout plans");
    }
    return null;
  }

  throw new AppError(403, ERROR_CODES.FORBIDDEN, "Access denied");
}

export async function listWorkoutPlansByMember(
  tenantId: string,
  memberId: string,
  actor: { userId: string; role: UserRole }
) {
  await assertTrainerMemberAccess(tenantId, actor, memberId);

  const plans = await db.orm.public.WorkoutPlan.where({ tenantId, memberId })
    .include("days")
    .all();

  const filtered =
    actor.role === "MEMBER" ? plans.filter((p) => p.status === "PUBLISHED") : plans;

  const enriched = await Promise.all(
    filtered.map(async (plan) => {
      const daysWithExercises = await Promise.all(
        (plan.days ?? [])
          .sort((a, b) => a.dayNumber - b.dayNumber)
          .map(async (day) => {
            const exercises = await db.orm.public.WorkoutExercise.where({
              workoutDayId: day.id,
            }).all();
            return {
              ...day,
              exercises: exercises.sort((a, b) => a.sortOrder - b.sortOrder),
            };
          })
      );
      return { ...plan, days: daysWithExercises };
    })
  );

  return enriched.sort((a, b) => b.version - a.version);
}

export async function createWorkoutPlan(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  input: {
    memberId: string;
    trainerId?: string;
    title: string;
    language: LanguagePreference;
    goal?: string;
    warmUp?: string;
    coolDown?: string;
    trainerNotes?: string;
    parentPlanId?: string;
    days: Array<{
      dayNumber: number;
      title: string;
      isRestDay: boolean;
      notes?: string;
      exercises: Array<{
        sortOrder: number;
        name: string;
        muscleGroup?: string;
        sets?: number;
        reps?: string;
        targetWeight?: string;
        restInterval?: string;
        tempo?: string;
        instructions?: string;
        demoMediaUrl?: string;
      }>;
    }>;
  },
  ipAddress?: string | null
) {
  const scopedTrainerId = await assertTrainerMemberAccess(tenantId, actor, input.memberId);
  const trainerId = scopedTrainerId ?? input.trainerId;
  if (!trainerId) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "trainerId is required");
  }

  let version = 1;
  if (input.parentPlanId) {
    const parent = await db.orm.public.WorkoutPlan.where({
      id: input.parentPlanId,
      tenantId,
    }).first();
    if (!parent) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Parent workout plan not found");
    }
    version = parent.version + 1;
  } else {
    const existing = await db.orm.public.WorkoutPlan.where({
      tenantId,
      memberId: input.memberId,
    }).all();
    if (existing.length > 0) {
      version = Math.max(...existing.map((p) => p.version)) + 1;
    }
  }

  const created = await db.transaction(async (tx) => {
    const plan = await tx.orm.public.WorkoutPlan.create({
      tenantId,
      memberId: input.memberId,
      trainerId,
      title: input.title,
      language: input.language,
      status: "DRAFT",
      version,
      parentPlanId: input.parentPlanId ?? null,
      goal: input.goal ?? null,
      warmUp: input.warmUp ?? null,
      coolDown: input.coolDown ?? null,
      trainerNotes: input.trainerNotes ?? null,
    });

    for (const dayInput of input.days) {
      const day = await tx.orm.public.WorkoutDay.create({
        workoutPlanId: plan.id,
        dayNumber: dayInput.dayNumber,
        title: dayInput.title,
        isRestDay: dayInput.isRestDay,
        notes: dayInput.notes ?? null,
      });

      for (const ex of dayInput.exercises) {
        await tx.orm.public.WorkoutExercise.create({
          workoutDayId: day.id,
          sortOrder: ex.sortOrder,
          name: ex.name,
          muscleGroup: ex.muscleGroup ?? null,
          sets: ex.sets ?? null,
          reps: ex.reps ?? null,
          targetWeight: ex.targetWeight ?? null,
          restInterval: ex.restInterval ?? null,
          tempo: ex.tempo ?? null,
          instructions: ex.instructions ?? null,
          demoMediaUrl: ex.demoMediaUrl ?? null,
        });
      }
    }

    return plan;
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "WORKOUT_PLAN_CREATED",
    entityType: "WorkoutPlan",
    entityId: created.id,
    metadata: { memberId: input.memberId, version },
    ipAddress,
  });

  return created;
}

export async function updateWorkoutPlan(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  planId: string,
  input: Partial<{
    title: string;
    language: LanguagePreference;
    goal: string;
    warmUp: string;
    coolDown: string;
    trainerNotes: string;
  }>,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.WorkoutPlan.where({ id: planId, tenantId }).first();
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Workout plan not found");
  }
  await assertTrainerMemberAccess(tenantId, actor, existing.memberId);

  if (existing.status === "PUBLISHED") {
    throw new AppError(
      400,
      ERROR_CODES.BAD_REQUEST,
      "Published plans cannot be edited directly; create a new version"
    );
  }

  const updated = await db.orm.public.WorkoutPlan.where({ id: planId }).updateFirst({
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.language !== undefined ? { language: input.language } : {}),
    ...(input.goal !== undefined ? { goal: input.goal } : {}),
    ...(input.warmUp !== undefined ? { warmUp: input.warmUp } : {}),
    ...(input.coolDown !== undefined ? { coolDown: input.coolDown } : {}),
    ...(input.trainerNotes !== undefined ? { trainerNotes: input.trainerNotes } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "WORKOUT_PLAN_UPDATED",
    entityType: "WorkoutPlan",
    entityId: planId,
    ipAddress,
  });

  return updated;
}

export async function publishWorkoutPlan(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  planId: string,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.WorkoutPlan.where({ id: planId, tenantId }).first();
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Workout plan not found");
  }
  await assertTrainerMemberAccess(tenantId, actor, existing.memberId);

  const updated = await db.transaction(async (tx) => {
    // Archive previously published plans for this member
    await tx.orm.public.WorkoutPlan.where({
      tenantId,
      memberId: existing.memberId,
      status: "PUBLISHED",
    }).updateAndCount({ status: "ARCHIVED" });

    return tx.orm.public.WorkoutPlan.where({ id: planId }).updateFirst({
      status: "PUBLISHED",
      publishedAt: new Date(),
    });
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "WORKOUT_PLAN_PUBLISHED",
    entityType: "WorkoutPlan",
    entityId: planId,
    ipAddress,
  });

  return updated;
}

export async function logWorkoutCompletion(
  tenantId: string,
  userId: string,
  planId: string,
  input: {
    workoutExerciseId?: string;
    completedDate: Date;
    completedSets?: number;
    actualWeight?: string;
    notes?: string;
  }
) {
  const member = await db.orm.public.Member.where({ userId, tenantId }).first();
  if (!member) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
  }

  const plan = await db.orm.public.WorkoutPlan.where({
    id: planId,
    tenantId,
    memberId: member.id,
  }).first();
  if (!plan || plan.status !== "PUBLISHED") {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Published workout plan not found");
  }

  return db.orm.public.WorkoutCompletionLog.create({
    tenantId,
    memberId: member.id,
    workoutPlanId: plan.id,
    workoutExerciseId: input.workoutExerciseId ?? null,
    completedDate: input.completedDate,
    completedSets: input.completedSets ?? null,
    actualWeight: input.actualWeight ?? null,
    notes: input.notes ?? null,
  });
}
