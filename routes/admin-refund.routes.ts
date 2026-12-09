import { Router } from "express";
import {
  getAdminRefundDetails,
  getAllRefunds,
  processRefund,
  updateRefundStatus,
  verifyRefundStatus,
} from "../controllers/admin-refund.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  adminRefundIdSchema,
  adminRefundQuerySchema,
  updateRefundStatusSchema,
} from "../validators/admin-refund.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.get("/", validate(adminRefundQuerySchema), getAllRefunds);
router.get("/:id", validate(adminRefundIdSchema), getAdminRefundDetails);
router.patch(
  "/:id/status",
  validate(updateRefundStatusSchema),
  updateRefundStatus,
);
router.post("/:id/process", validate(adminRefundIdSchema), processRefund);
router.post("/:id/verify", validate(adminRefundIdSchema), verifyRefundStatus);

export default router;
