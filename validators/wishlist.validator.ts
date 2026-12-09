
import { z } from "zod";

export const addToWishlistSchema = z.object({
  body: z.object({
    productId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, "Invalid product ID"),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const wishlistItemIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    productId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, "Invalid product ID"),
  }),
  query: z.object({}).optional(),
});
