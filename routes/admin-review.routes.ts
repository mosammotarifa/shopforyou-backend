import { Router } from "express";
import {
  getAllReviews,
  updateReviewStatus,
} from "../controllers/admin-review.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { updateReviewStatusSchema } from "../validators/review.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

// GET all reviews
router.get("/", getAllReviews);

// Approve or reject a review
router.patch(
  "/:id/status",
  validate(updateReviewStatusSchema),
  updateReviewStatus
);

export default router;
