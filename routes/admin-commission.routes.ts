import { Router } from "express";
import {
  getAdminCommissionDetails,
  getAllCommissions,
  updateCommissionStatus,
} from "../controllers/admin-commission.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  adminCommissionIdSchema,
  adminCommissionQuerySchema,
  updateCommissionStatusSchema,
} from "../validators/admin-commission.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.get("/", validate(adminCommissionQuerySchema), getAllCommissions);
router.get("/:id", validate(adminCommissionIdSchema), getAdminCommissionDetails);
router.patch(
  "/:id/status",
  validate(updateCommissionStatusSchema),
  updateCommissionStatus,
);

export default router;