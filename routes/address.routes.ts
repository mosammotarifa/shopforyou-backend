import { Router } from "express";

import {
  createAddress,
  getMyAddresses,
  updateAddress,
  deleteAddress,
} from "../controllers/address.controller.js";

import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";

import {
  createAddressSchema,
  updateAddressSchema,
  addressIdSchema,
} from "../validators/address.validators.js";

const router = Router();

router.use(requireAuth, authorizeRoles("customer"));

// Get all addresses
router.get("/", getMyAddresses);

// Create address
router.post("/", validate(createAddressSchema), createAddress);

// Update address
router.patch("/:id", validate(updateAddressSchema), updateAddress);

// Delete address
router.delete("/:id", validate(addressIdSchema), deleteAddress);

export default router;
