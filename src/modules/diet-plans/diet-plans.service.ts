import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { LanguagePreference, UserRole } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { toDecimal } from "../../common/utils/money.js";
import { db } from "../../config/database.js";

async function assertTrainerMemberAccess(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  memberId: string
): Promise<string | null> {
  if (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") return null;

  if (actor.role === "TRAINER") {
    const trainer = await db.orm.public.Trainer.where({ userId: actor.userId, tenantId }).first();
    if (!trainer) throw new AppError(403, ERROR_CODES.FORBIDDEN, "Trainer profile not found");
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
      throw new AppError(403, ERROR_CODES.FORBIDDEN, "You can only view your own diet plans");
    }
    return null;
  }

  throw new AppError(403, ERROR_CODES.FORBIDDEN, "Access denied");
}

export async function listDietPlansByMember(
  tenantId: string,
  memberId: string,
  actor: { userId: string; role: UserRole }
) {
  await assertTrainerMemberAccess(tenantId, actor, memberId);

  const plans = await db.orm.public.DietPlan.where({ tenantId, memberId })
    .include("meals")
    .all();

  const filtered =
    actor.role === "MEMBER" ? plans.filter((p) => p.status === "PUBLISHED") : plans;

  const enriched = await Promise.all(
    filtered.map(async (plan) => {
      const mealsWithItems = await Promise.all(
        (plan.meals ?? [])
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map(async (meal) => {
            const items = await db.orm.public.DietFoodItem.where({ dietMealId: meal.id }).all();
            return { ...meal, items: items.sort((a, b) => a.sortOrder - b.sortOrder) };
          })
      );
      return { ...plan, meals: mealsWithItems };
    })
  );

  return enriched.sort((a, b) => b.version - a.version);
}

export async function createDietPlan(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  input: {
    memberId: string;
    trainerId?: string;
    title: string;
    language: LanguagePreference;
    targetCalories?: number;
    trainerNotes?: string;
    parentPlanId?: string;
    meals: Array<{
      sortOrder: number;
      mealName: string;
      mealTime?: string;
      preparationNotes?: string;
      items: Array<{
        sortOrder: number;
        name: string;
        quantity: string;
        unit: string;
        calories?: number;
        proteinGrams?: number;
        carbsGrams?: number;
        fatGrams?: number;
        notes?: string;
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
    const parent = await db.orm.public.DietPlan.where({
      id: input.parentPlanId,
      tenantId,
    }).first();
    if (!parent) throw new AppError(404, ERROR_CODES.NOT_FOUND, "Parent diet plan not found");
    version = parent.version + 1;
  } else {
    const existing = await db.orm.public.DietPlan.where({
      tenantId,
      memberId: input.memberId,
    }).all();
    if (existing.length > 0) {
      version = Math.max(...existing.map((p) => p.version)) + 1;
    }
  }

  const created = await db.transaction(async (tx) => {
    const plan = await tx.orm.public.DietPlan.create({
      tenantId,
      memberId: input.memberId,
      trainerId,
      title: input.title,
      language: input.language,
      status: "DRAFT",
      version,
      parentPlanId: input.parentPlanId ?? null,
      targetCalories: input.targetCalories ?? null,
      trainerNotes: input.trainerNotes ?? null,
    });

    for (const mealInput of input.meals) {
      const meal = await tx.orm.public.DietMeal.create({
        dietPlanId: plan.id,
        sortOrder: mealInput.sortOrder,
        mealName: mealInput.mealName,
        mealTime: mealInput.mealTime ?? null,
        preparationNotes: mealInput.preparationNotes ?? null,
      });

      for (const item of mealInput.items) {
        await tx.orm.public.DietFoodItem.create({
          dietMealId: meal.id,
          sortOrder: item.sortOrder,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          calories: item.calories ?? null,
          proteinGrams: item.proteinGrams !== undefined ? toDecimal(item.proteinGrams) : null,
          carbsGrams: item.carbsGrams !== undefined ? toDecimal(item.carbsGrams) : null,
          fatGrams: item.fatGrams !== undefined ? toDecimal(item.fatGrams) : null,
          notes: item.notes ?? null,
        });
      }
    }

    return plan;
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "DIET_PLAN_CREATED",
    entityType: "DietPlan",
    entityId: created.id,
    metadata: { memberId: input.memberId, version },
    ipAddress,
  });

  return created;
}

export async function updateDietPlan(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  planId: string,
  input: Partial<{
    title: string;
    language: LanguagePreference;
    targetCalories: number;
    trainerNotes: string;
  }>,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.DietPlan.where({ id: planId, tenantId }).first();
  if (!existing) throw new AppError(404, ERROR_CODES.NOT_FOUND, "Diet plan not found");
  await assertTrainerMemberAccess(tenantId, actor, existing.memberId);

  if (existing.status === "PUBLISHED") {
    throw new AppError(
      400,
      ERROR_CODES.BAD_REQUEST,
      "Published plans cannot be edited directly; create a new version"
    );
  }

  const updated = await db.orm.public.DietPlan.where({ id: planId }).updateFirst({
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.language !== undefined ? { language: input.language } : {}),
    ...(input.targetCalories !== undefined ? { targetCalories: input.targetCalories } : {}),
    ...(input.trainerNotes !== undefined ? { trainerNotes: input.trainerNotes } : {}),
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "DIET_PLAN_UPDATED",
    entityType: "DietPlan",
    entityId: planId,
    ipAddress,
  });

  return updated;
}

export async function publishDietPlan(
  tenantId: string,
  actor: { userId: string; role: UserRole },
  planId: string,
  ipAddress?: string | null
) {
  const existing = await db.orm.public.DietPlan.where({ id: planId, tenantId }).first();
  if (!existing) throw new AppError(404, ERROR_CODES.NOT_FOUND, "Diet plan not found");
  await assertTrainerMemberAccess(tenantId, actor, existing.memberId);

  const updated = await db.transaction(async (tx) => {
    await tx.orm.public.DietPlan.where({
      tenantId,
      memberId: existing.memberId,
      status: "PUBLISHED",
    }).updateAndCount({ status: "ARCHIVED" });

    return tx.orm.public.DietPlan.where({ id: planId }).updateFirst({
      status: "PUBLISHED",
      publishedAt: new Date(),
    });
  });

  await recordAuditLog({
    tenantId,
    actorId: actor.userId,
    action: "DIET_PLAN_PUBLISHED",
    entityType: "DietPlan",
    entityId: planId,
    ipAddress,
  });

  return updated;
}
