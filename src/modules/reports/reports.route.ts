import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import * as reportsController from "./reports.controller.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));
router.get("/financial", reportsController.financial);
router.get("/attendance", reportsController.attendance);

export default router;
