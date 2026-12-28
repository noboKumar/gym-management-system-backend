import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as cardsController from "./membership-cards.controller.js";
import { generateCardsSchema, memberIdParamSchema } from "./membership-cards.validation.js";

const router = Router();

router.use(authenticate);

router.get("/me", authorize("MEMBER"), cardsController.getMe);
router.get("/", authorize("ADMIN"), cardsController.list);
router.post(
  "/generate",
  authorize("ADMIN"),
  validateRequest({ body: generateCardsSchema }),
  cardsController.generate
);
router.post(
  "/:memberId/rotate",
  authorize("ADMIN"),
  validateRequest({ params: memberIdParamSchema }),
  cardsController.rotate
);
router.post(
  "/:memberId/revoke",
  authorize("ADMIN"),
  validateRequest({ params: memberIdParamSchema }),
  cardsController.revoke
);

export default router;
