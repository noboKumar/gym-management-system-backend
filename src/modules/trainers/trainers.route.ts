import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as trainersController from "./trainers.controller.js";
import {
  createTrainerSchema,
  trainerIdParamSchema,
  updateTrainerSchema,
} from "./trainers.validation.js";

const router = Router();

router.get("/public", trainersController.listPublic);

router.use(authenticate);

router.get("/", authorize("ADMIN", "TRAINER", "MEMBER", "USER"), trainersController.list);
router.get(
  "/:id",
  authorize("ADMIN", "TRAINER", "MEMBER"),
  validateRequest({ params: trainerIdParamSchema }),
  trainersController.getById
);
router.post(
  "/",
  authorize("ADMIN"),
  validateRequest({ body: createTrainerSchema }),
  trainersController.create
);
router.patch(
  "/:id",
  authorize("ADMIN"),
  validateRequest({ params: trainerIdParamSchema, body: updateTrainerSchema }),
  trainersController.update
);
router.delete(
  "/:id",
  authorize("ADMIN"),
  validateRequest({ params: trainerIdParamSchema }),
  trainersController.remove
);

export default router;
