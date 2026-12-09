import { Router } from "express";
import {
  getMyRefunds,
  getRefundDetails,
  requestRefund,
} from "../controllers/refund.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  refundIdSchema,
  refundQuerySchema,
  requestRefundSchema,
} from "../validators/refund.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("customer"));

router.post("/", validate(requestRefundSchema), requestRefund);
router.get("/", validate(refundQuerySchema), getMyRefunds);
router.get("/:id", validate(refundIdSchema), getRefundDetails);

export default router;
