import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as gymsController from "./gyms.controller.js";
import { updateGymSettingsSchema } from "./gyms.validation.js";

const router = Router();

router.get("/branding", gymsController.getBranding);

router.use(authenticate);
router.get("/settings", authorize("ADMIN", "TRAINER", "MEMBER"), gymsController.getSettings);
router.patch(
  "/settings",
  authorize("ADMIN"),
  validateRequest({ body: updateGymSettingsSchema }),
  gymsController.updateSettings
);

export default router;
