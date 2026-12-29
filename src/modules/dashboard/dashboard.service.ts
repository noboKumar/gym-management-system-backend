import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { db, pgPool } from "../../config/database.js";
import { getAttendanceReport, getFinancialReport } from "../reports/reports.service.js";

export async function getAdminDashboard(tenantId: string) {
  const currentMonth = new Date().toISOString().slice(0, 7);

  const [memberStats, liveInside, financial, attendance, pendingPayments, pendingJoinRequests, latestPendingReqRes] = await Promise.all([
    pgPool.query<{
      total_members: string;
      active_members: string;
      pending_approval: string;
      expired_members: string;
    }>(
      `
      SELECT
        COUNT(*) FILTER (WHERE "deletedAt" IS NULL)::text AS total_members,
        COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND "status" = 'ACTIVE')::text AS active_members,
        COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND "approvalStatus" = 'PENDING')::text AS pending_approval,
        COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND "status" = 'EXPIRED')::text AS expired_members
      FROM "public"."members"
      WHERE "tenantId" = $1
      `,
      [tenantId]
    ),
    pgPool.query<{ inside_count: string }>(
      `
      SELECT COUNT(*)::text AS inside_count
      FROM "public"."attendance_sessions"
      WHERE "tenantId" = $1 AND "state" = 'INSIDE_GYM'
      `,
      [tenantId]
    ),
    getFinancialReport(tenantId, currentMonth),
    getAttendanceReport(tenantId, currentMonth),
    pgPool.query<{ pending_count: string }>(
      `
      SELECT COUNT(*)::text AS pending_count
      FROM "public"."payments"
      WHERE "tenantId" = $1 AND "verificationStatus" = 'PENDING_VERIFICATION'
      `,
      [tenantId]
    ),
    pgPool.query<{ pending_count: string }>(
      `
      SELECT COUNT(*)::text AS pending_count
      FROM "public"."join_requests"
      WHERE "tenantId" = $1 AND "status" = 'PENDING'
      `,
      [tenantId]
    ),
    pgPool.query<{
      id: string;
      fullName: string;
      phone: string;
      email: string | null;
      createdAt: Date;
    }>(
      `
      SELECT "id", "fullName", "phone", "email", "createdAt"
      FROM "public"."join_requests"
      WHERE "tenantId" = $1 AND "status" = 'PENDING'
      ORDER BY "createdAt" DESC, "id" DESC
      LIMIT 1
      `,
      [tenantId]
    ),
  ]);

  const latestReq = latestPendingReqRes.rows[0];

  return {
    members: {
      total: Number(memberStats.rows[0]?.total_members ?? 0),
      active: Number(memberStats.rows[0]?.active_members ?? 0),
      pendingApproval: Number(memberStats.rows[0]?.pending_approval ?? 0),
      expired: Number(memberStats.rows[0]?.expired_members ?? 0),
    },
    currentlyInsideCount: Number(liveInside.rows[0]?.inside_count ?? 0),
    pendingPaymentVerifications: Number(pendingPayments.rows[0]?.pending_count ?? 0),
    pendingMemberRequestsCount: Number(pendingJoinRequests.rows[0]?.pending_count ?? 0),
    latestPendingRequest: latestReq
      ? {
          id: latestReq.id,
          fullName: latestReq.fullName,
          phone: latestReq.phone,
          email: latestReq.email,
          createdAt: latestReq.createdAt.toISOString(),
        }
      : null,
    financial,
    attendance,
  };
}

export async function getTrainerDashboard(tenantId: string, userId: string) {
  const trainer = await db.orm.public.Trainer.where({ userId, tenantId }).first();
  if (!trainer || trainer.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Trainer profile not found");
  }

  const [ptEnrollments, workoutPlans, dietPlans, classes] = await Promise.all([
    db.orm.public.PtEnrollment.where({ tenantId, trainerId: trainer.id })
      .include("member")
      .include("package")
      .all(),
    db.orm.public.WorkoutPlan.where({ tenantId, trainerId: trainer.id }).all(),
    db.orm.public.DietPlan.where({ tenantId, trainerId: trainer.id }).all(),
    db.orm.public.GymClass.where({ tenantId, trainerId: trainer.id, isActive: true }).all(),
  ]);

  return {
    trainer: {
      id: trainer.id,
      fullName: trainer.fullName,
      status: trainer.status,
      compensationModel: trainer.compensationModel,
    },
    activePtEnrollments: ptEnrollments.filter((e) => e.status === "ACTIVE").length,
    assignedEnrollments: ptEnrollments,
    workoutPlansCount: workoutPlans.length,
    dietPlansCount: dietPlans.length,
    assignedClassesCount: classes.length,
  };
}

export async function getMemberDashboard(tenantId: string, userId: string) {
  const member = await db.orm.public.Member.where({ userId, tenantId })
    .include("assignedTrainer")
    .first();
  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
  }

  const [
    settings,
    memberships,
    activeAttendance,
    payments,
    ptEnrollments,
    publishedWorkouts,
    publishedDiets,
  ] = await Promise.all([
    db.orm.public.GymSettings.where({ tenantId }).first(),
    db.orm.public.Membership.where({ tenantId, memberId: member.id }).include("plan").all(),
    db.orm.public.AttendanceSession.where({
      tenantId,
      memberId: member.id,
      state: "INSIDE_GYM",
    }).first(),
    db.orm.public.Payment.where({ tenantId, memberId: member.id }).all(),
    db.orm.public.PtEnrollment.where({ tenantId, memberId: member.id })
      .include("package")
      .include("trainer")
      .all(),
    db.orm.public.WorkoutPlan.where({
      tenantId,
      memberId: member.id,
      status: "PUBLISHED",
    }).all(),
    db.orm.public.DietPlan.where({
      tenantId,
      memberId: member.id,
      status: "PUBLISHED",
    }).all(),
  ]);

  const currentMembership =
    memberships.sort((a, b) => b.endDate.getTime() - a.endDate.getTime())[0] ?? null;

  return {
    gymName: settings?.gymName ?? "IRON HOUSE FITNESS",
    showWelcome: member.approvalStatus === "APPROVED" && member.welcomeAcknowledgedAt === null,
    member: {
      id: member.id,
      memberCode: member.memberCode,
      fullName: member.fullName,
      status: member.status,
      approvalStatus: member.approvalStatus,
      assignedTrainer: member.assignedTrainer,
    },
    currentMembership,
    isCheckedIn: Boolean(activeAttendance),
    activeAttendance,
    recentPayments: payments
      .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
      .slice(0, 10),
    ptEnrollments,
    publishedWorkoutPlansCount: publishedWorkouts.length,
    publishedDietPlansCount: publishedDiets.length,
  };
}
