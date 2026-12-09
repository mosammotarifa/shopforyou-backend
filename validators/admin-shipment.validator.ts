import { z } from "zod";

export const adminShipmentQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      status: z
        .enum([
          "pending",
          "processing",
          "shipped",
          "in_transit",
          "out_for_delivery",
          "delivered",
          "failed",
          "returned",
        ])
        .optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
    })
    .optional(),
});

export const adminShipmentIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid shipment ID"),
  }),
  query: z.object({}).optional(),
});
