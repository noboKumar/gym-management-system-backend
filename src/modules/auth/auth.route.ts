import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { authenticate } from "../../common/middleware/authenticate.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import { sendError } from "../../common/utils/response.js";
import { env } from "../../config/env.js";
import * as authController from "./auth.controller.js";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "./auth.validation.js";

const router = Router();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 1000 : env.loginRateLimitMax,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(
      res,
      429,
      ERROR_CODES.RATE_LIMITED,
      "Too many login attempts, please try again later"
    );
  },
});

router.post("/login", loginRateLimiter, validateRequest({ body: loginSchema }), authController.login);
router.post("/register", validateRequest({ body: registerSchema }), authController.register);
router.post(
  "/forgot-password",
  validateRequest({ body: forgotPasswordSchema }),
  authController.forgotPassword
);
router.post(
  "/reset-password",
  validateRequest({ body: resetPasswordSchema }),
  authController.resetPassword
);

router.use(authenticate);
router.post("/logout", authController.logout);
router.get("/me", authController.getMe);
router.post("/refresh", authController.refresh);
router.post(
  "/change-password",
  validateRequest({ body: changePasswordSchema }),
  authController.changePassword
);

export default router;
