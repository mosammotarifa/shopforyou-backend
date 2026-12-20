import { Router } from "express";
import {
  getMyPayments,
  getPaymentStatus,
  handleStripeWebhook,
  initiatePayment,
  verifyStripeSession,
} from "../controllers/payment.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  initiatePaymentSchema,
  paymentIdSchema,
  paymentQuerySchema,
  verifyStripeSessionSchema,
} from "../validators/payment.validator.js";

const router = Router();

// Public Stripe webhook endpoint (expects raw Buffer body configured in index.ts)
router.post("/webhook", handleStripeWebhook);

// Customer payment endpoints
router.post(
  "/initiate",
  requireAuth,
  authorizeRoles("customer"),
  validate(initiatePaymentSchema),
  initiatePayment,
);

router.post(
  "/verify-session",
  requireAuth,
  authorizeRoles("customer"),
  validate(verifyStripeSessionSchema),
  verifyStripeSession,
);

router.get(
  "/",
  requireAuth,
  authorizeRoles("customer"),
  validate(paymentQuerySchema),
  getMyPayments,
);

router.get(
  "/:id",
  requireAuth,
  authorizeRoles("customer"),
  validate(paymentIdSchema),
  getPaymentStatus,
);

export default router;
