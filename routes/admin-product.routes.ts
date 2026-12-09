import { Router } from "express";
import {
  getPendingProducts,
  approveProduct,
  rejectProduct,
} from "../controllers/admin-product.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  adminProductIdSchema,
  rejectProductSchema,
} from "../validators/admin-product.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.get("/", getPendingProducts);
router.patch("/:id/approve", validate(adminProductIdSchema), approveProduct);
router.patch("/:id/reject", validate(rejectProductSchema), rejectProduct);

export default router;
