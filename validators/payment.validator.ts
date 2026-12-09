import { z } from "zod";

export const initiatePaymentSchema = z.object({
  body: z.object({
    orderId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid order ID"),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const paymentIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid payment ID"),
  }),
  query: z.object({}).optional(),
});
