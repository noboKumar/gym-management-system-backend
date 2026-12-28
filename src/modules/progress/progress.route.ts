import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as progressController from "./progress.controller.js";
import { createProgressSchema, memberIdParamSchema } from "./progress.validation.js";

const router = Router();

router.use(authenticate);

router.get(
  "/:memberId",
  authorize("ADMIN", "TRAINER", "MEMBER"),
  validateRequest({ params: memberIdParamSchema }),
  progressController.listByMember
);
router.post(
  "/",
  authorize("ADMIN", "TRAINER", "MEMBER"),
  validateRequest({ body: createProgressSchema }),
  progressController.create
);

export default router;
