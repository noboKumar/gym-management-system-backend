import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import * as dashboardController from "./dashboard.controller.js";

const router = Router();

router.use(authenticate);

router.get("/admin", authorize("ADMIN"), dashboardController.adminDashboard);
router.get("/trainer", authorize("TRAINER"), dashboardController.trainerDashboard);
router.get("/member", authorize("MEMBER"), dashboardController.memberDashboard);

export default router;
