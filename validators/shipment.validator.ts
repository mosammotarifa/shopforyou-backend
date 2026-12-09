
import { z } from "zod";

export const createShipmentSchema = z.object({
  body: z.object({
    subOrderId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, "Invalid suborder ID"),

    courierName: z.string().trim().min(2).max(100),

    trackingNumber: z.string().trim().min(3).max(100),

    trackingUrl: z.string().url().optional(),
  }),
});

export const updateShipmentStatusSchema = z.object({
  body: z.object({
    status: z.enum([
      "shipped",
      "in_transit",
      "out_for_delivery",
      "delivered",
    ]),
  }),

  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid shipment ID"),
  }),
});

export const shipmentIdSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid shipment ID"),
  }),
});
