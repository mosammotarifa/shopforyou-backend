
import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { createStoreSchema, updateStoreSchema } from "../validators/store.validator.js";
import { createStore, getMyStore, updateMyStore } from "../controllers/store.controllers.js";


const router = Router();

router.post(
  "/",
  requireAuth,
  authorizeRoles("seller"),
  validate(createStoreSchema),
  createStore
);
router.get(
  "/my-store",
  requireAuth,
  authorizeRoles("seller"),
  getMyStore
);
router.patch(
  "/my-store",
  requireAuth,
  authorizeRoles("seller"),
  validate(updateStoreSchema),
  updateMyStore
);

export default router;
