
import { Router } from "express";

import {
  addToWishlist,
  getWishlist,
  removeFromWishlist,
} from "../controllers/wishlist.controller.js";

import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";

import {
  addToWishlistSchema,
  wishlistItemIdSchema,
} from "../validators/wishlist.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("customer"));

// Get wishlist
router.get("/", getWishlist);

// Add product
router.post("/", validate(addToWishlistSchema), addToWishlist);

// Remove product
router.delete(
  "/:productId",
  validate(wishlistItemIdSchema),
  removeFromWishlist
);

export default router;
