import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as supplementsController from "./supplements.controller.js";
import {
  createProductSchema,
  productIdParamSchema,
  recordMovementSchema,
} from "./supplements.validation.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.get("/", supplementsController.list);
router.post("/", validateRequest({ body: createProductSchema }), supplementsController.create);
router.post(
  "/:id/movements",
  validateRequest({ params: productIdParamSchema, body: recordMovementSchema }),
  supplementsController.moveStock
);

export default router;
