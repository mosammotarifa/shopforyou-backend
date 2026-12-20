import { Router } from "express";
import {
  createCategory,
  deleteCategory,
  getAdminCategories,
  getAdminCategoryDetails,
  updateCategory,
} from "../controllers/category.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  adminCategoryQuerySchema,
  categoryIdSchema,
  createCategorySchema,
  updateCategorySchema,
} from "../validators/category.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.get("/", validate(adminCategoryQuerySchema), getAdminCategories);
router.get("/:id", validate(categoryIdSchema), getAdminCategoryDetails);
router.post("/", validate(createCategorySchema), createCategory);
router.patch("/:id", validate(updateCategorySchema), updateCategory);
router.delete("/:id", validate(categoryIdSchema), deleteCategory);

export default router;
