import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { authorize } from "../../common/middleware/authorize.js";
import { validateRequest } from "../../common/middleware/validate-request.js";
import * as expensesController from "./expenses.controller.js";
import {
  createExpenseSchema,
  expenseIdParamSchema,
  updateExpenseSchema,
} from "./expenses.validation.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.get("/", expensesController.list);
router.get("/summary", expensesController.summary);
router.post("/", validateRequest({ body: createExpenseSchema }), expensesController.create);
router.patch(
  "/:id",
  validateRequest({ params: expenseIdParamSchema, body: updateExpenseSchema }),
  expensesController.update
);
router.delete(
  "/:id",
  validateRequest({ params: expenseIdParamSchema }),
  expensesController.remove
);

export default router;
