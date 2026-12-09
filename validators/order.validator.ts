
import { z } from "zod";
import { idParamSchema, paginationQueryFields } from "./common.validator.js";

export const orderIdSchema = idParamSchema("order ID");

export const orderQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object(paginationQueryFields(50)).optional(),
});

export const checkoutSchema = z.object({
  body: z.object({
    addressId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, "Invalid address ID"),

    paymentMethod: z.enum(["cod", "online"]),
    couponCode: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .transform((value) => value.toUpperCase())
      .optional(),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});
