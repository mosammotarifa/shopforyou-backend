import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  categoryIdSchema,
  createCategorySchema,
  updateCategorySchema,
} from "../validators/category.validator.js";
import {
  createCategory,
  deleteCategory,
  getAllCategories,
  updateCategory,
} from "../controllers/category.controller.js";

const router = Router();

router.get("/", getAllCategories);
router.post(
  "/",
  requireAuth,
  authorizeRoles("admin"),
  validate(createCategorySchema),
  createCategory
);
router.patch(
  "/:id",
  requireAuth,
  authorizeRoles("admin"),
  validate(updateCategorySchema),
  updateCategory
);
router.delete(
  "/:id",
  requireAuth,
  authorizeRoles("admin"),
  validate(categoryIdSchema),
  deleteCategory
);

export default router;
