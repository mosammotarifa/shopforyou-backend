import { Router } from "express";
import { applyCoupon } from "../controllers/coupon.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { applyCouponSchema } from "../validators/coupon.validator.js";

const router = Router();

router.post(
  "/apply",
  requireAuth,
  authorizeRoles("customer"),
  validate(applyCouponSchema),
  applyCoupon
);

export default router;
