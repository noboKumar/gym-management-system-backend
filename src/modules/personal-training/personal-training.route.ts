import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as ptController from "./personal-training.controller.js";
import {
  assignTrainerSchema,
  createPtEnrollmentSchema,
  createPtPackageSchema,
  idParamSchema,
  updatePtPackageSchema,
} from "./personal-training.validation.js";

const router = Router();

router.use(authenticate);

router.get("/packages", ptController.listPackages);
router.post(
  "/packages",
  authorize("ADMIN"),
  validateRequest({ body: createPtPackageSchema }),
  ptController.createPackage
);
router.patch(
  "/packages/:id",
  authorize("ADMIN"),
  validateRequest({ params: idParamSchema, body: updatePtPackageSchema }),
  ptController.updatePackage
);

router.get("/members", authorize("ADMIN", "TRAINER", "MEMBER"), ptController.listEnrollments);
router.get("/enrollments", authorize("ADMIN", "TRAINER", "MEMBER"), ptController.listEnrollments);
router.post(
  "/enrollments",
  authorize("ADMIN", "MEMBER"),
  validateRequest({ body: createPtEnrollmentSchema }),
  ptController.createEnrollment
);
router.post(
  "/enrollments/:id/assign-trainer",
  authorize("ADMIN"),
  validateRequest({ params: idParamSchema, body: assignTrainerSchema }),
  ptController.assignTrainer
);
router.post(
  "/enrollments/:id/suspend",
  authorize("ADMIN"),
  validateRequest({ params: idParamSchema }),
  ptController.suspendEnrollment
);
router.post(
  "/enrollments/:id/use-session",
  authorize("ADMIN", "TRAINER"),
  validateRequest({ params: idParamSchema }),
  ptController.useSession
);

export default router;
