import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as applicationsController from "./membership-applications.controller.js";
import {
  applicationIdParamSchema,
  approveApplicationSchema,
  listApplicationsQuerySchema,
  rejectApplicationSchema,
} from "./membership-applications.validation.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  authorize("ADMIN", "USER", "MEMBER"),
  validateRequest({ query: listApplicationsQuerySchema }),
  applicationsController.list
);
router.get(
  "/:id",
  authorize("ADMIN", "USER", "MEMBER"),
  validateRequest({ params: applicationIdParamSchema }),
  applicationsController.getById
);
router.patch(
  "/:id/approve",
  authorize("ADMIN"),
  validateRequest({ params: applicationIdParamSchema, body: approveApplicationSchema }),
  applicationsController.approve
);
router.patch(
  "/:id/reject",
  authorize("ADMIN"),
  validateRequest({ params: applicationIdParamSchema, body: rejectApplicationSchema }),
  applicationsController.reject
);

export default router;
