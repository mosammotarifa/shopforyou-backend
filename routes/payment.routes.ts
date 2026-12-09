import { Router } from "express";
import {
  getMyPayments,
  getPaymentStatus,
  initiatePayment,
  paymentCancel,
  paymentFail,
  paymentIPN,
  paymentSuccess,
} from "../controllers/payment.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  initiatePaymentSchema,
  paymentIdSchema,
} from "../validators/payment.validator.js";

const router = Router();

// Public gateway callbacks
router.post("/success", paymentSuccess);
router.post("/fail", paymentFail);
router.post("/cancel", paymentCancel);
router.post("/ipn", paymentIPN);

// Customer payment initiation & history
router.post(
  "/initiate",
  requireAuth,
  authorizeRoles("customer"),
  validate(initiatePaymentSchema),
  initiatePayment
);

router.get("/", requireAuth, authorizeRoles("customer"), getMyPayments);

router.get(
  "/:id",
  requireAuth,
  authorizeRoles("customer"),
  validate(paymentIdSchema),
  getPaymentStatus
);

export default router;
