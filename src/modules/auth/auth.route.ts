import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import * as authController from "./auth.controller.js";

const router = Router();

router.use(authenticate);
router.get("/me", authController.getMe);

export default router;
