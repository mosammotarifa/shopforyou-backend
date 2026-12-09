import { z } from "zod";
import { objectIdString } from "./common.validator.js";

export const adminCommissionQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      status: z.enum(["pending", "approved", "paid", "cancelled"]).optional(),
      sellerId: z.string().trim().min(1).optional(),
      storeId: objectIdString("store ID").optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
    })
    .optional(),
});

export const adminCommissionIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: objectIdString("commission ID"),
  }),
  query: z.object({}).optional(),
});

export const updateCommissionStatusSchema = z.object({
  body: z.object({
    status: z.enum(["approved", "paid", "cancelled"]),
  }),
  params: z.object({
    id: objectIdString("commission ID"),
  }),
  query: z.object({}).optional(),
});

export const sellerCommissionQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(10),
      status: z
        .enum(["pending", "approved", "paid", "cancelled"])
        .optional(),
    })
    .optional(),
});
