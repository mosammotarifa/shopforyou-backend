import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { requireApprovedSeller } from "../middlewares/approved-seller.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  createProductSchema,
  createProductVariantSchema,
  productIdSchema,
  updateProductSchema,
  updateProductVariantSchema,
} from "../validators/product.validator.js";
import {
  createProduct,
  createProductVariant,
  deleteProduct,
  getAllProducts,
  getMyProducts,
  getProductDetails,
  submitProductForReview,
  updateProduct,
  updateProductVariant,
} from "../controllers/product.controller.js";

const router = Router();

router.post(
  "/",
  requireAuth,
  authorizeRoles("seller"),
  requireApprovedSeller,
  validate(createProductSchema),
  createProduct
);
router.post(
  "/variants",
  requireAuth,
  authorizeRoles("seller"),
  requireApprovedSeller,
  validate(createProductVariantSchema),
  createProductVariant
);
router.patch(
  "/variants/:id",
  requireAuth,
  authorizeRoles("seller"),
  requireApprovedSeller,
  validate(updateProductVariantSchema),
  updateProductVariant
);
router.get(
  "/my-products",
  requireAuth,
  authorizeRoles("seller"),
  requireApprovedSeller,
  getMyProducts
);
router.get("/", getAllProducts);
router.get("/:id", validate(productIdSchema), getProductDetails);
router.patch(
  "/:id/submit",
  requireAuth,
  authorizeRoles("seller"),
  requireApprovedSeller,
  validate(productIdSchema),
  submitProductForReview
);
router.patch(
  "/:id",
  requireAuth,
  authorizeRoles("seller"),
  requireApprovedSeller,
  validate(updateProductSchema),
  updateProduct
);
router.delete(
  "/:id",
  requireAuth,
  authorizeRoles("seller"),
  requireApprovedSeller,
  validate(productIdSchema),
  deleteProduct
);

export default router;
