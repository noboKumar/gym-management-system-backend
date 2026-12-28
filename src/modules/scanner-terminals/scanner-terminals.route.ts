import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as terminalsController from "./scanner-terminals.controller.js";
import {
  createTerminalSchema,
  terminalIdParamSchema,
  updateTerminalStatusSchema,
} from "./scanner-terminals.validation.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.get("/", terminalsController.list);
router.post("/", validateRequest({ body: createTerminalSchema }), terminalsController.create);
router.patch(
  "/:id/status",
  validateRequest({ params: terminalIdParamSchema, body: updateTerminalStatusSchema }),
  terminalsController.updateStatus
);

export default router;
