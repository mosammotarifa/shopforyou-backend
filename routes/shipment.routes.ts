import { Router } from "express";
import {
  createShipment,
  getMyShipments,
  getShipmentDetails,
  updateShipmentStatus,
} from "../controllers/shipment.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  createShipmentSchema,
  shipmentIdSchema,
  updateShipmentStatusSchema,
} from "../validators/shipment.validator.js";

const router = Router();

// Customer shipment tracking
router.get(
  "/my-shipments",
  requireAuth,
  authorizeRoles("customer"),
  getMyShipments
);

// Seller shipment management
router.post(
  "/",
  requireAuth,
  authorizeRoles("seller"),
  validate(createShipmentSchema),
  createShipment
);

router.patch(
  "/:id/status",
  requireAuth,
  authorizeRoles("seller"),
  validate(updateShipmentStatusSchema),
  updateShipmentStatus
);

router.get(
  "/:id",
  requireAuth,
  authorizeRoles("customer"),
  validate(shipmentIdSchema),
  getShipmentDetails
);

export default router;
