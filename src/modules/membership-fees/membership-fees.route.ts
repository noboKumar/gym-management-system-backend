import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as membershipFeesController from "./membership-fees.controller.js";
import {
  freezeMemberSchema,
  memberIdParamSchema,
  paymentIdParamSchema,
  renewAndPaySchema,
  unfreezeMemberSchema,
} from "./membership-fees.validation.js";

const router = Router();

router.use(authenticate, authorize("ADMIN", "SUPER_ADMIN"));

router.get("/", membershipFeesController.list);
router.get(
  "/members/:memberId",
  validateRequest({ params: memberIdParamSchema }),
  membershipFeesController.memberDetail
);
router.post(
  "/members/:memberId/renew",
  validateRequest({ params: memberIdParamSchema, body: renewAndPaySchema }),
  membershipFeesController.renewAndPay
);
router.post(
  "/members/:memberId/freeze",
  validateRequest({ params: memberIdParamSchema, body: freezeMemberSchema }),
  membershipFeesController.freeze
);
router.post(
  "/members/:memberId/unfreeze",
  validateRequest({ params: memberIdParamSchema, body: unfreezeMemberSchema }),
  membershipFeesController.unfreeze
);
router.get(
  "/invoices/:paymentId",
  validateRequest({ params: paymentIdParamSchema }),
  membershipFeesController.getInvoice
);

export default router;
