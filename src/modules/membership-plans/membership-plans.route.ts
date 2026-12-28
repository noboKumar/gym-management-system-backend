import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as plansController from "./membership-plans.controller.js";
import {
  createMembershipPlanSchema,
  planIdParamSchema,
  updateMembershipPlanSchema,
} from "./membership-plans.validation.js";

const router = Router();

router.get("/public", plansController.listPublic);

router.use(authenticate);
router.get("/", plansController.list);
router.post(
  "/",
  authorize("ADMIN"),
  validateRequest({ body: createMembershipPlanSchema }),
  plansController.create
);
router.patch(
  "/:id",
  authorize("ADMIN"),
  validateRequest({ params: planIdParamSchema, body: updateMembershipPlanSchema }),
  plansController.update
);

export default router;
