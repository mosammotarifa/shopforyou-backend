import { z } from "zod";
import { objectIdString } from "./common.validator.js";

export const requestRefundSchema = z.object({
  body: z.object({
    orderId: objectIdString("order ID"),
    amount: z.number().int().positive().optional(),
    reason: z
      .string()
      .trim()
      .min(5, "Reason must be at least 5 characters")
      .max(500),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const refundIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: objectIdString("refund ID"),
  }),
  query: z.object({}).optional(),
});

export const refundQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      status: z
        .enum([
          "requested",
          "approved",
          "rejected",
          "processing",
          "completed",
          "failed",
        ])
        .optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(10),
    })
    .optional(),
});
