import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as workoutController from "./workout-plans.controller.js";
import {
  createWorkoutPlanSchema,
  logWorkoutCompletionSchema,
  memberIdParamSchema,
  planIdParamSchema,
  updateWorkoutPlanSchema,
} from "./workout-plans.validation.js";

const router = Router();

router.use(authenticate);

router.get(
  "/:memberId",
  authorize("ADMIN", "TRAINER", "MEMBER"),
  validateRequest({ params: memberIdParamSchema }),
  workoutController.listByMember
);
router.post(
  "/",
  authorize("ADMIN", "TRAINER"),
  validateRequest({ body: createWorkoutPlanSchema }),
  workoutController.create
);
router.patch(
  "/:id",
  authorize("ADMIN", "TRAINER"),
  validateRequest({ params: planIdParamSchema, body: updateWorkoutPlanSchema }),
  workoutController.update
);
router.post(
  "/:id/publish",
  authorize("ADMIN", "TRAINER"),
  validateRequest({ params: planIdParamSchema }),
  workoutController.publish
);
router.post(
  "/:id/complete",
  authorize("MEMBER"),
  validateRequest({ params: planIdParamSchema, body: logWorkoutCompletionSchema }),
  workoutController.logCompletion
);

export default router;
