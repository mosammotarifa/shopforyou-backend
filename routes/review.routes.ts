import { Router } from "express";
import {
  createReview,
  getProductRatingSummary,
  getProductReviews,
} from "../controllers/review.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  createReviewSchema,
  productReviewsParamSchema,
  productSummaryParamSchema,
} from "../validators/review.validator.js";

const router = Router();

// Public: Get approved reviews for a product
router.get(
  "/product/:productId",
  validate(productReviewsParamSchema),
  getProductReviews
);
router.get(
  "/product/:productId/summary",
  validate(productSummaryParamSchema),
  getProductRatingSummary
);

// Customer: Create a review
router.post(
  "/",
  requireAuth,
  authorizeRoles("customer"),
  validate(createReviewSchema),
  createReview
);

export default router;
