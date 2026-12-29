import dotenv from "dotenv";
import { generateOpaqueToken, hashToken } from "../../src/common/utils/crypto.js";
import { toDecimal } from "../../src/common/utils/money.js";
import { auth } from "../../src/config/better-auth.js";
import { db, disconnectDatabase } from "../../src/config/database.js";
import { ensureCustomIndexes } from "./ensure-indexes.js";

dotenv.config({ path: ".env.local" });
dotenv.config();

async function seed(): Promise<void> {
  if (
    process.env["NODE_ENV"] === "production" &&
    process.env["ALLOW_DEMO_SEED"] !== "true"
  ) {
    console.log("Demo seed is disabled in production.");
    return;
  }

  await ensureCustomIndexes();

  // 1. Demo Tenant
  let tenant = await db.orm.public.Tenant.where({ slug: "iron-house-fitness" }).first();
  if (!tenant) {
    tenant = await db.orm.public.Tenant.create({
      slug: "iron-house-fitness",
      name: "IRON HOUSE FITNESS",
      domain: "ironhousefitness.bd",
      isActive: true,
    });
  }

  // 2. Gym Settings
  const existingSettings = await db.orm.public.GymSettings.where({
    tenantId: tenant.id,
  }).first();
  if (!existingSettings) {
    await db.orm.public.GymSettings.create({
      tenantId: tenant.id,
      gymName: "IRON HOUSE FITNESS",
      tagline: "Strength & Conditioning Club · Dhaka",
      address: "House 42, Road 11, Banani, Dhaka 1213",
      phone: "01711000000",
      email: "info@ironhouse.bd",
      currency: "BDT",
      timezone: "Asia/Dhaka",
      defaultLanguage: "EN",
      receiptFooter: "Thank you for training at IRON HOUSE FITNESS!",
      gracePeriodDays: 3,
      allowDueCheckIn: false,
      attendanceCooldownSec: 5,
      ptEnabled: true,
    });
  }

  // 3. Demo Users (development-only credentials via Better Auth)
  const demoUsers = [
    {
      email: process.env["SEED_ADMIN_EMAIL"] ?? "admin@ironhouse.demo",
      phone: "01711000011",
      fullName: "Tariqul Islam (Admin)",
      role: "ADMIN" as const,
      password: process.env["SEED_ADMIN_PASSWORD"] ?? "Admin@12345",
    },
    {
      email: process.env["SEED_TRAINER_EMAIL"] ?? "trainer@ironhouse.demo",
      phone: "01711000012",
      fullName: "Mahmudul Hasan (Coach)",
      role: "TRAINER" as const,
      password: process.env["SEED_TRAINER_PASSWORD"] ?? "Trainer@12345",
    },
    {
      email: process.env["SEED_MEMBER_EMAIL"] ?? "member@ironhouse.demo",
      phone: "01711000013",
      fullName: "Rafiqul Islam (Member)",
      role: "MEMBER" as const,
      password: process.env["SEED_MEMBER_PASSWORD"] ?? "Member@12345",
    },
    {
      email: process.env["SEED_USER_EMAIL"] ?? "user@ironhouse.demo",
      phone: "01711000014",
      fullName: "Nadia Rahman (Applicant)",
      role: "USER" as const,
      password: process.env["SEED_USER_PASSWORD"] ?? "User@12345",
    },
  ];

  const userMap = new Map<string, string>();
  for (const u of demoUsers) {
    let authUser = await db.orm.public.AuthUser.where({ email: u.email }).first();
    if (!authUser) {
      const created = await auth.api.signUpEmail({
        body: {
          email: u.email,
          password: u.password,
          name: u.fullName,
        },
      });
      if (created?.user?.id) {
        authUser = await db.orm.public.AuthUser.where({ id: created.user.id }).first();
      }
    }

    let gymUser = await db.orm.public.User.where({
      tenantId: tenant.id,
      email: u.email,
    }).first();

    if (!gymUser && authUser) {
      gymUser = await db.orm.public.User.where({ authUserId: authUser.id }).first();
    }

    if (!gymUser) {
      gymUser = await db.orm.public.User.where({
        tenantId: tenant.id,
        phone: u.phone,
      }).first();
    }

    if (!gymUser) {
      gymUser = await db.orm.public.User.create({
        tenantId: tenant.id,
        authUserId: authUser?.id ?? null,
        email: u.email,
        phone: u.phone,
        passwordHash: null,
        fullName: u.fullName,
        role: u.role,
        status: "ACTIVE",
      });
    } else {
      gymUser = await db.orm.public.User.where({ id: gymUser.id }).updateFirst({
        ...(authUser && !gymUser.authUserId ? { authUserId: authUser.id } : {}),
        email: u.email,
        fullName: u.fullName,
        phone: gymUser.phone ?? u.phone,
        role: u.role,
        status: "ACTIVE",
      });
    }
    if (gymUser) {
      userMap.set(u.role, gymUser.id);
    }
  }

  // 4. Membership Plans
  const plansData = [
    {
      slug: "monthly-standard",
      name: "Monthly Standard",
      durationType: "MONTHLY" as const,
      durationDays: 30,
      priceBdt: 2500,
      registrationFeeBdt: 1000,
      features: ["Full Gym Access", "Locker Room", "QR Digital Card"],
      isPopular: false,
    },
    {
      slug: "quarterly-pro",
      name: "Quarterly Pro",
      durationType: "QUARTERLY" as const,
      durationDays: 90,
      priceBdt: 6500,
      registrationFeeBdt: 500,
      features: ["Full Gym Access", "Group Classes", "Body Assessment"],
      isPopular: true,
    },
    {
      slug: "yearly-elite",
      name: "Yearly Elite",
      durationType: "YEARLY" as const,
      durationDays: 365,
      priceBdt: 22000,
      registrationFeeBdt: 0,
      features: ["All Access", "Priority PT Booking", "2 Free Guest Passes/mo"],
      isPopular: false,
    },
  ];

  let quarterlyPlanId = "";
  for (const p of plansData) {
    let plan = await db.orm.public.MembershipPlan.where({
      tenantId: tenant.id,
      slug: p.slug,
    }).first();
    if (!plan) {
      plan = await db.orm.public.MembershipPlan.create({
        tenantId: tenant.id,
        slug: p.slug,
        name: p.name,
        durationType: p.durationType,
        durationDays: p.durationDays,
        priceBdt: toDecimal(p.priceBdt),
        registrationFeeBdt: toDecimal(p.registrationFeeBdt),
        features: p.features,
        isPopular: p.isPopular,
        isActive: true,
      });
    }
    if (p.slug === "quarterly-pro") quarterlyPlanId = plan.id;
  }

  // 5. Trainer Profile
  const seededTrainerUserId = userMap.get("TRAINER") ?? null;
  let trainer = await db.orm.public.Trainer.where({
    tenantId: tenant.id,
    phone: "01711000002",
  }).first();
  if (!trainer) {
    trainer = await db.orm.public.Trainer.create({
      tenantId: tenant.id,
      userId: seededTrainerUserId,
      fullName: "Mahmudul Hasan",
      phone: "01711000002",
      email: "trainer@ironhouse.demo",
      specializations: ["Strength & Conditioning", "Fat Loss", "Hypertrophy"],
      compensationModel: "SALARY",
      baseSalaryBdt: toDecimal(25000),
      perSessionRateBdt: toDecimal(0),
      commissionPercent: toDecimal(10),
      status: "ACTIVE",
    });
  } else if (seededTrainerUserId && trainer.userId !== seededTrainerUserId) {
    trainer = await db.orm.public.Trainer.where({ id: trainer.id }).updateFirst({
      userId: seededTrainerUserId,
      email: "trainer@ironhouse.demo",
    });
  }

  // 6. Member Profile + Membership + Card
  const seededMemberUserId = userMap.get("MEMBER") ?? null;
  let member = await db.orm.public.Member.where({
    tenantId: tenant.id,
    memberCode: "IH-1001",
  }).first();
  if (!member) {
    member = await db.orm.public.Member.create({
      tenantId: tenant.id,
      userId: seededMemberUserId,
      memberCode: "IH-1001",
      fullName: "Rafiqul Islam",
      phone: "01711000003",
      email: "member@ironhouse.demo",
      approvalStatus: "APPROVED",
      welcomeAcknowledgedAt: new Date(),
      status: "ACTIVE",
      assignedTrainerId: trainer.id,
    });
  } else {
    member = await db.orm.public.Member.where({ id: member.id }).updateFirst({
      ...(seededMemberUserId && member.userId !== seededMemberUserId
        ? { userId: seededMemberUserId, email: "member@ironhouse.demo" }
        : {}),
      ...(member.welcomeAcknowledgedAt === null
        ? { welcomeAcknowledgedAt: member.updatedAt }
        : {}),
    });
  }

  const existingMembership = await db.orm.public.Membership.where({
    tenantId: tenant.id,
    memberId: member.id,
  }).first();
  if (!existingMembership && quarterlyPlanId) {
    const start = new Date();
    const end = new Date(start.getTime() + 90 * 86_400_000);
    const graceEnd = new Date(end.getTime() + 3 * 86_400_000);
    const membership = await db.orm.public.Membership.create({
      tenantId: tenant.id,
      memberId: member.id,
      planId: quarterlyPlanId,
      status: "ACTIVE",
      paymentStatus: "PAID",
      startDate: start,
      endDate: end,
      graceEndDate: graceEnd,
      packageFeeBdt: toDecimal(6500),
      registrationFeeBdt: toDecimal(0),
      discountBdt: toDecimal(0),
      totalPayableBdt: toDecimal(6500),
      paidAmountBdt: toDecimal(6500),
      dueAmountBdt: toDecimal(0),
    });

    await db.orm.public.Payment.create({
      tenantId: tenant.id,
      memberId: member.id,
      membershipId: membership.id,
      purpose: "MEMBERSHIP",
      method: "BKASH",
      amountBdt: toDecimal(6500),
      refundedAmountBdt: toDecimal(0),
      transactionRef: "BKH-SEED-0001",
      senderMobile: "01711000003",
      verificationStatus: "VERIFIED",
      verifiedById: userMap.get("ADMIN") ?? null,
      verifiedAt: new Date(),
      receiptNumber: "RCP-SEED-1001",
    });
  }

  const existingCard = await db.orm.public.MembershipCard.where({
    tenantId: tenant.id,
    memberId: member.id,
  }).first();
  if (!existingCard) {
    await db.orm.public.MembershipCard.create({
      tenantId: tenant.id,
      memberId: member.id,
      cardNumber: "CARD-IH-1001",
      qrToken: `ihf_qr_${generateOpaqueToken(24)}`,
      status: "ACTIVE",
    });
  }

  // 7. Scanner Terminal
  const existingTerminal = await db.orm.public.ScannerTerminal.where({
    tenantId: tenant.id,
    name: "Main Gate Scanner",
  }).first();
  if (!existingTerminal) {
    await db.orm.public.ScannerTerminal.create({
      tenantId: tenant.id,
      name: "Main Gate Scanner",
      location: "Ground Floor Reception",
      terminalKeyHash: hashToken("ihf_demo_terminal_key_replace_in_prod"),
      status: "ENABLED",
    });
  }

  // 8. PT Package
  const ptPkg = await db.orm.public.PtPackage.where({
    tenantId: tenant.id,
    name: "12-Session Transformation",
  }).first();
  if (!ptPkg) {
    await db.orm.public.PtPackage.create({
      tenantId: tenant.id,
      name: "12-Session Transformation",
      description: "1-on-1 coaching with customized workout and Bangla/English diet plan",
      durationDays: 30,
      sessionsPerWeek: 3,
      totalSessions: 12,
      priceBdt: toDecimal(8000),
      isActive: true,
    });
  }

  // 9. Sample Bilingual Workout & Diet Plan
  const existingWorkout = await db.orm.public.WorkoutPlan.where({
    tenantId: tenant.id,
    memberId: member.id,
  }).first();
  if (!existingWorkout) {
    const wp = await db.orm.public.WorkoutPlan.create({
      tenantId: tenant.id,
      memberId: member.id,
      trainerId: trainer.id,
      title: "Foundation Strength (সাপ্তাহিক রুটিন)",
      language: "MIXED",
      status: "PUBLISHED",
      version: 1,
      goal: "Build lean muscle & core strength",
      warmUp: "10 min brisk walk + dynamic shoulder mobility",
      coolDown: "5 min static stretching",
      trainerNotes: "প্রতিটি সেটের পর ৬০ সেকেন্ড বিশ্রাম নিন।",
      publishedAt: new Date(),
    });
    const day1 = await db.orm.public.WorkoutDay.create({
      workoutPlanId: wp.id,
      dayNumber: 1,
      title: "Push Day (Chest & Shoulders)",
      isRestDay: false,
    });
    await db.orm.public.WorkoutExercise.create({
      workoutDayId: day1.id,
      sortOrder: 1,
      name: "Barbell Bench Press",
      muscleGroup: "Chest",
      sets: 4,
      reps: "8-10",
      targetWeight: "50 kg",
      restInterval: "90s",
      instructions: "Control the eccentric for 2 seconds",
    });
  }

  const existingDiet = await db.orm.public.DietPlan.where({
    tenantId: tenant.id,
    memberId: member.id,
  }).first();
  if (!existingDiet) {
    const dp = await db.orm.public.DietPlan.create({
      tenantId: tenant.id,
      memberId: member.id,
      trainerId: trainer.id,
      title: "Balanced Bangladeshi Lean Diet",
      language: "MIXED",
      status: "PUBLISHED",
      version: 1,
      targetCalories: 2200,
      trainerNotes: "দিনে অন্তত ৩-৪ লিটার পানি পান করুন।",
      publishedAt: new Date(),
    });
    const meal1 = await db.orm.public.DietMeal.create({
      dietPlanId: dp.id,
      sortOrder: 1,
      mealName: "সকালের নাস্তা (Breakfast)",
      mealTime: "08:00 AM",
    });
    await db.orm.public.DietFoodItem.create({
      dietMealId: meal1.id,
      sortOrder: 1,
      name: "সেদ্ধ ডিম (Boiled Eggs)",
      quantity: "3",
      unit: "pieces",
    });
  }

  // 10. Sample Join Requests (1 approved for demo member, 1 pending for demo user)
  const adminUserId = userMap.get("ADMIN") ?? null;
  const memberUserId = userMap.get("MEMBER") ?? null;
  const applicantUserId = userMap.get("USER") ?? null;

  if (memberUserId) {
    const existingApprovedReq = await db.orm.public.JoinRequest.where({
      tenantId: tenant.id,
      userId: memberUserId,
    }).first();
    if (!existingApprovedReq) {
      await db.orm.public.JoinRequest.create({
        tenantId: tenant.id,
        userId: memberUserId,
        fullName: "Rafiqul Islam (Member)",
        phone: "01711000003",
        email: "member@ironhouse.demo",
        planId: quarterlyPlanId || null,
        notes: "Strength & hypertrophy program",
        status: "APPROVED",
        reviewedById: adminUserId,
        reviewedAt: new Date(),
      });
    }
  }

  if (applicantUserId) {
    const existingPendingReq = await db.orm.public.JoinRequest.where({
      tenantId: tenant.id,
      userId: applicantUserId,
      status: "PENDING",
    }).first();
    if (!existingPendingReq) {
      await db.orm.public.JoinRequest.create({
        tenantId: tenant.id,
        userId: applicantUserId,
        fullName: "Nadia Rahman (Applicant)",
        phone: "01711000004",
        email: "user@ironhouse.demo",
        planId: quarterlyPlanId || null,
        notes: "Looking to start evening strength training 4 days/week",
        status: "PENDING",
      });
    }
  }

  console.log("Seed completed for IRON HOUSE FITNESS");
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
