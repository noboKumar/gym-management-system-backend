import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../common/middleware/authenticate.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as notificationsController from "./notifications.controller.js";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate);
router.get("/", notificationsController.list);
router.post(
  "/:id/read",
  validateRequest({ params: idParamSchema }),
  notificationsController.markRead
);

export default router;
