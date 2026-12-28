import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as paymentsController from "./payments.controller.js";
import {
  createPaymentSchema,
  paymentIdParamSchema,
  refundPaymentSchema,
  verifyPaymentSchema,
} from "./payments.validation.js";

const router = Router();

router.use(authenticate);

router.get("/", authorize("ADMIN", "MEMBER"), paymentsController.list);
router.post(
  "/",
  authorize("ADMIN", "MEMBER"),
  validateRequest({ body: createPaymentSchema }),
  paymentsController.create
);
router.post(
  "/:id/verify",
  authorize("ADMIN"),
  validateRequest({ params: paymentIdParamSchema, body: verifyPaymentSchema }),
  paymentsController.verify
);
router.post(
  "/:id/refund",
  authorize("ADMIN"),
  validateRequest({ params: paymentIdParamSchema, body: refundPaymentSchema }),
  paymentsController.refund
);

export default router;
