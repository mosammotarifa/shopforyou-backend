
import { Router } from "express";

import {
  addToCart,
  getCart,
  updateCartItem,
  removeCartItem,
} from "../controllers/cart.controller.js";

import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";

import {
  addToCartSchema,
  updateCartItemSchema,
  cartItemIdSchema,
} from "../validators/cart.validator.js";

const router = Router();

// All cart routes require customer authentication.
router.use(requireAuth, authorizeRoles("customer"));

// Get customer's cart
router.get("/", getCart);

// Add product to cart
router.post("/", validate(addToCartSchema), addToCart);

// Update cart item quantity
router.patch(
  "/:itemId",
  validate(updateCartItemSchema),
  updateCartItem
);

// Remove cart item
router.delete(
  "/:itemId",
  validate(cartItemIdSchema),
  removeCartItem
);

export default router;
