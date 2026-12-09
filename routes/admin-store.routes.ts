import { Router } from "express";
import {
  approveStore,
  getAllStores,
  rejectStore,
} from "../controllers/admin-store.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  rejectStoreSchema,
  storeIdSchema,
} from "../validators/admin-store.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.get("/", getAllStores);
router.patch("/:id/approve", validate(storeIdSchema), approveStore);
router.patch("/:id/reject", validate(rejectStoreSchema), rejectStore);

export default router;
