import { Router } from "express";

import {
  cancelMyOrder,
  checkout,
  getMyOrders,
  getOrderDetails,
} from "../controllers/order.controller.js";

import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";

import {
  checkoutSchema,
  orderIdSchema,
  orderQuerySchema,
} from "../validators/order.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("customer"));

// Create order from customer's cart
router.post("/checkout", validate(checkoutSchema), checkout);
router.get("/", validate(orderQuerySchema), getMyOrders);
router.get("/:id", validate(orderIdSchema), getOrderDetails);
router.patch("/:id/cancel", validate(orderIdSchema), cancelMyOrder);

export default router;
