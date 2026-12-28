import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as classesController from "./classes.controller.js";
import {
  bookClassSchema,
  createClassSchema,
  createSessionSchema,
  idParamSchema,
} from "./classes.validation.js";

const router = Router();

router.use(authenticate);

router.get("/", classesController.list);
router.post(
  "/",
  authorize("ADMIN"),
  validateRequest({ body: createClassSchema }),
  classesController.create
);
router.get("/sessions", classesController.listSessions);
router.post(
  "/sessions",
  authorize("ADMIN"),
  validateRequest({ body: createSessionSchema }),
  classesController.createSession
);
router.post(
  "/sessions/:id/book",
  authorize("ADMIN", "MEMBER"),
  validateRequest({ params: idParamSchema, body: bookClassSchema }),
  classesController.bookSession
);
router.post(
  "/bookings/:id/cancel",
  authorize("ADMIN", "MEMBER"),
  validateRequest({ params: idParamSchema }),
  classesController.cancelBooking
);

export default router;
