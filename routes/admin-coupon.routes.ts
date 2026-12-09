import { Router } from "express";
import {
  createCoupon,
  deleteCoupon,
  getAllCoupons,
  updateCoupon,
} from "../controllers/admin-coupon.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  adminCouponQuerySchema,
  couponIdSchema,
  createCouponSchema,
  updateCouponSchema,
} from "../validators/coupon.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.post("/", validate(createCouponSchema), createCoupon);
router.get("/", validate(adminCouponQuerySchema), getAllCoupons);
router.patch("/:id", validate(updateCouponSchema), updateCoupon);
router.delete("/:id", validate(couponIdSchema), deleteCoupon);

export default router;
