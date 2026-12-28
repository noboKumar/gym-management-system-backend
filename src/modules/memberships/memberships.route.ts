import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as membershipsController from "./memberships.controller.js";
import {
  createMembershipSchema,
  freezeMembershipSchema,
  membershipIdParamSchema,
  renewMembershipSchema,
} from "./memberships.validation.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.get("/", membershipsController.list);
router.post(
  "/",
  validateRequest({ body: createMembershipSchema }),
  membershipsController.create
);
router.post(
  "/:id/renew",
  validateRequest({ params: membershipIdParamSchema, body: renewMembershipSchema }),
  membershipsController.renew
);
router.post(
  "/:id/activate",
  validateRequest({ params: membershipIdParamSchema }),
  membershipsController.activate
);
router.post(
  "/:id/freeze",
  validateRequest({ params: membershipIdParamSchema, body: freezeMembershipSchema }),
  membershipsController.freeze
);
router.post(
  "/:id/unfreeze",
  validateRequest({ params: membershipIdParamSchema }),
  membershipsController.unfreeze
);
router.post(
  "/:id/suspend",
  validateRequest({ params: membershipIdParamSchema }),
  membershipsController.suspend
);

export default router;
