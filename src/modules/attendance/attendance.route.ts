import { Router, type NextFunction, type Request, type Response } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as attendanceController from "./attendance.controller.js";
import {
  analyticsQuerySchema,
  attendanceIdParamSchema,
  checkInOutSchema,
  correctAttendanceSchema,
  lookupMemberQuerySchema,
  memberParamSchema,
  qrScanSchema,
  verifyAdminExitSchema,
} from "./attendance.validation.js";

const router = Router();

function authenticateScannerOrAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.header("x-terminal-key")) {
    next();
    return;
  }
  void authenticate(req, res, (err?: unknown) => {
    if (err) {
      next(err);
      return;
    }
    authorize("ADMIN")(req, res, next);
  });
}

router.post(
  "/scan",
  authenticateScannerOrAdmin,
  validateRequest({ body: qrScanSchema }),
  attendanceController.scan
);

router.use(authenticate);

router.post(
  "/check-in",
  authorize("ADMIN", "MEMBER"),
  validateRequest({ body: checkInOutSchema }),
  attendanceController.checkIn
);
router.post(
  "/check-out",
  authorize("ADMIN", "MEMBER"),
  validateRequest({ body: checkInOutSchema }),
  attendanceController.checkOut
);
router.get("/", authorize("ADMIN"), attendanceController.list);
router.get("/live", authorize("ADMIN"), attendanceController.live);
router.get("/stats", authorize("ADMIN"), attendanceController.stats);
router.get(
  "/lookup",
  authorize("ADMIN"),
  validateRequest({ query: lookupMemberQuerySchema }),
  attendanceController.lookup
);
router.get(
  "/analytics",
  authorize("ADMIN"),
  validateRequest({ query: analyticsQuerySchema }),
  attendanceController.analytics
);
router.get(
  "/member/:memberId",
  authorize("ADMIN", "MEMBER"),
  validateRequest({ params: memberParamSchema }),
  attendanceController.memberSummary
);
router.post(
  "/kiosk/verify-exit",
  authorize("ADMIN", "SUPER_ADMIN"),
  validateRequest({ body: verifyAdminExitSchema }),
  attendanceController.verifyKioskExit
);
router.patch(
  "/:id/correct",
  authorize("ADMIN"),
  validateRequest({ params: attendanceIdParamSchema, body: correctAttendanceSchema }),
  attendanceController.correct
);

export default router;
