
import { z } from "zod";

export const addToCartSchema = z.object({
  body: z.object({
    variantId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid variant ID"),
    quantity: z.number().int().min(1).max(100),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const updateCartItemSchema = z.object({
  body: z.object({
    quantity: z.number().int().min(1).max(100),
  }),
  params: z.object({
    itemId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid cart item ID"),
  }),
  query: z.object({}).optional(),
});

export const cartItemIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    itemId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid cart item ID"),
  }),
  query: z.object({}).optional(),
});
