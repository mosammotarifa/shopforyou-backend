import { Router } from "express";
import {
  getAdminShipmentDetails,
  getAllShipments,
} from "../controllers/admin-shipment.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  adminShipmentIdSchema,
  adminShipmentQuerySchema,
} from "../validators/admin-shipment.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.get("/", validate(adminShipmentQuerySchema), getAllShipments);
router.get("/:id", validate(adminShipmentIdSchema), getAdminShipmentDetails);

export default router;
