import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as tenantsController from "./tenants.controller.js";
import { createTenantSchema } from "./tenants.validation.js";

const router = Router();

router.use(authenticate);

router.get("/current", tenantsController.getCurrent);
router.get("/", authorize("SUPER_ADMIN"), tenantsController.list);
router.post(
  "/",
  authorize("SUPER_ADMIN"),
  validateRequest({ body: createTenantSchema }),
  tenantsController.create
);

export default router;
