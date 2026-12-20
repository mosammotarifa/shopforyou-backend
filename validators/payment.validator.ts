import { z } from "zod";
import { objectIdString, paginationQueryFields } from "./common.validator.js";

export const initiatePaymentSchema = z.object({
  body: z.object({
    orderId: objectIdString("order ID"),
    mode: z.enum(["checkout", "payment_intent"]).default("checkout"),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const verifyStripeSessionSchema = z.object({
  body: z.object({
    sessionId: z.string().trim().min(1, "Stripe session ID is required"),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const paymentQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      status: z.enum(["pending", "paid", "failed", "refunded"]).optional(),
      ...paginationQueryFields(50),
    })
    .optional(),
});

export const paymentIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: objectIdString("payment ID"),
  }),
  query: z.object({}).optional(),
});
