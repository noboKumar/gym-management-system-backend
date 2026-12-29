import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as membersController from "./members.controller.js";
import {
  createJoinRequestSchema,
  createMemberSchema,
  memberIdParamSchema,
  reviewJoinRequestSchema,
  updateMemberSchema,
  walkInRegistrationSchema,
} from "./members.validation.js";

const router = Router();

router.use(authenticate);

router.get("/me", authorize("MEMBER"), membersController.getMe);
router.post(
  "/me/acknowledge-welcome",
  authorize("MEMBER"),
  membersController.acknowledgeWelcome
);
router.get(
  "/join-requests",
  authorize("ADMIN", "USER", "MEMBER"),
  membersController.listJoinRequests
);
router.post(
  "/join-requests",
  authorize("USER", "MEMBER", "ADMIN"),
  validateRequest({ body: createJoinRequestSchema }),
  membersController.submitJoinRequest
);
router.post(
  "/join-requests/:id/review",
  authorize("ADMIN"),
  validateRequest({ params: memberIdParamSchema, body: reviewJoinRequestSchema }),
  membersController.reviewJoinRequest
);

router.get("/", authorize("ADMIN", "TRAINER"), membersController.list);
router.get(
  "/:id",
  authorize("ADMIN", "TRAINER", "MEMBER"),
  validateRequest({ params: memberIdParamSchema }),
  membersController.getById
);
router.post(
  "/walk-in",
  authorize("ADMIN"),
  validateRequest({ body: walkInRegistrationSchema }),
  membersController.registerWalkIn
);
router.post(
  "/",
  authorize("ADMIN"),
  validateRequest({ body: createMemberSchema }),
  membersController.create
);
router.patch(
  "/:id",
  authorize("ADMIN"),
  validateRequest({ params: memberIdParamSchema, body: updateMemberSchema }),
  membersController.update
);
router.post(
  "/:id/approve",
  authorize("ADMIN"),
  validateRequest({ params: memberIdParamSchema }),
  membersController.approve
);
router.post(
  "/:id/reject",
  authorize("ADMIN"),
  validateRequest({ params: memberIdParamSchema }),
  membersController.reject
);
router.delete(
  "/:id",
  authorize("ADMIN"),
  validateRequest({ params: memberIdParamSchema }),
  membersController.remove
);

export default router;
