import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as dietController from "./diet-plans.controller.js";
import {
  createDietPlanSchema,
  memberIdParamSchema,
  planIdParamSchema,
  updateDietPlanSchema,
} from "./diet-plans.validation.js";

const router = Router();

router.use(authenticate);

router.get(
  "/:memberId",
  authorize("ADMIN", "TRAINER", "MEMBER"),
  validateRequest({ params: memberIdParamSchema }),
  dietController.listByMember
);
router.post(
  "/",
  authorize("ADMIN", "TRAINER"),
  validateRequest({ body: createDietPlanSchema }),
  dietController.create
);
router.patch(
  "/:id",
  authorize("ADMIN", "TRAINER"),
  validateRequest({ params: planIdParamSchema, body: updateDietPlanSchema }),
  dietController.update
);
router.post(
  "/:id/publish",
  authorize("ADMIN", "TRAINER"),
  validateRequest({ params: planIdParamSchema }),
  dietController.publish
);

export default router;
