import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as usersController from "./users.controller.js";
import {
  createUserSchema,
  updateUserStatusSchema,
  userIdParamSchema,
} from "./users.validation.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.get("/", usersController.listUsers);
router.post("/", validateRequest({ body: createUserSchema }), usersController.createUser);
router.patch(
  "/:id/status",
  validateRequest({ params: userIdParamSchema, body: updateUserStatusSchema }),
  usersController.updateStatus
);

export default router;
