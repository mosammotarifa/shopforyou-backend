import { z } from "zod";
import { objectIdString } from "./common.validator.js";

export const adminRefundQuerySchema = z.object({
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
      orderId: objectIdString("order ID").optional(),
      customerId: z.string().trim().min(1).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
    })
    .optional(),
});

export const adminRefundIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: objectIdString("refund ID"),
  }),
  query: z.object({}).optional(),
});

export const updateRefundStatusSchema = z.object({
  body: z.object({
    status: z.enum(["approved", "rejected", "completed", "failed"]),
    adminNote: z.string().trim().min(3).max(500).optional(),
    failureReason: z.string().trim().min(3).max(500).optional(),
  }),
  params: z.object({
    id: objectIdString("refund ID"),
  }),
  query: z.object({}).optional(),
});
