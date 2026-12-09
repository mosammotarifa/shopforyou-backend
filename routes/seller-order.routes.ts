import { Router } from "express";
import {
  getMySellerOrders,
  getSellerOrderDetails,
  updateSellerOrderStatus,
} from "../controllers/seller-order.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  sellerOrderIdSchema,
  sellerOrderQuerySchema,
  updateSellerOrderStatusSchema,
} from "../validators/seller-order.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("seller"));

router.get("/", validate(sellerOrderQuerySchema), getMySellerOrders);
router.get("/:id", validate(sellerOrderIdSchema), getSellerOrderDetails);
router.patch(
  "/:id/status",
  validate(updateSellerOrderStatusSchema),
  updateSellerOrderStatus
);

export default router;
