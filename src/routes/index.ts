import { Router } from "express";
import { sendSuccess } from "../common/utils/response.js";
import attendanceRoutes from "../modules/attendance/attendance.route.js";
import authRoutes from "../modules/auth/auth.route.js";
import classesRoutes from "../modules/classes/classes.route.js";
import dashboardRoutes from "../modules/dashboard/dashboard.route.js";
import dietPlansRoutes from "../modules/diet-plans/diet-plans.route.js";
import expensesRoutes from "../modules/expenses/expenses.route.js";
import gymsRoutes from "../modules/gyms/gyms.route.js";
import membershipApplicationsRoutes from "../modules/membership-applications/membership-applications.route.js";
import membershipCardsRoutes from "../modules/membership-cards/membership-cards.route.js";
import membershipFeesRoutes from "../modules/membership-fees/membership-fees.route.js";
import membershipPlansRoutes from "../modules/membership-plans/membership-plans.route.js";
import membershipsRoutes from "../modules/memberships/memberships.route.js";
import membersRoutes from "../modules/members/members.route.js";
import notificationsRoutes from "../modules/notifications/notifications.route.js";
import paymentsRoutes from "../modules/payments/payments.route.js";
import personalTrainingRoutes from "../modules/personal-training/personal-training.route.js";
import progressRoutes from "../modules/progress/progress.route.js";
import reportsRoutes from "../modules/reports/reports.route.js";
import scannerTerminalsRoutes from "../modules/scanner-terminals/scanner-terminals.route.js";
import supplementsRoutes from "../modules/supplements/supplements.route.js";
import tenantsRoutes from "../modules/tenants/tenants.route.js";
import trainersRoutes from "../modules/trainers/trainers.route.js";
import usersRoutes from "../modules/users/users.route.js";
import workoutPlansRoutes from "../modules/workout-plans/workout-plans.route.js";

const router = Router();

router.get("/", (_req, res) => {
  sendSuccess(res, {
    name: "IRON HOUSE FITNESS API",
    version: "v1",
  });
});

router.use("/auth", authRoutes);
router.use("/tenants", tenantsRoutes);
router.use("/gym", gymsRoutes);
router.use("/users", usersRoutes);
router.use("/membership-plans", membershipPlansRoutes);
router.use("/trainers", trainersRoutes);
router.use("/members", membersRoutes);
router.use("/memberships", membershipsRoutes);
router.use("/membership-fees", membershipFeesRoutes);
router.use("/membership-applications", membershipApplicationsRoutes);
router.use("/membership-cards", membershipCardsRoutes);
router.use("/scanner-terminals", scannerTerminalsRoutes);
router.use("/attendance", attendanceRoutes);
router.use("/personal-training", personalTrainingRoutes);
router.use("/payments", paymentsRoutes);
router.use("/workout-plans", workoutPlansRoutes);
router.use("/diet-plans", dietPlansRoutes);
router.use("/progress", progressRoutes);
router.use("/expenses", expensesRoutes);
router.use("/classes", classesRoutes);
router.use("/supplements", supplementsRoutes);
router.use("/notifications", notificationsRoutes);
router.use("/reports", reportsRoutes);
router.use("/dashboard", dashboardRoutes);

export default router;
