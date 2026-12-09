
import { z } from "zod";

export const storeIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid store ID"),
  }),
  query: z.object({}).optional(),
});

export const rejectStoreSchema = z.object({
  body: z.object({
    rejectionReason: z.string().trim().min(5).max(500),
  }),
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid store ID"),
  }),
  query: z.object({}).optional(),
});
