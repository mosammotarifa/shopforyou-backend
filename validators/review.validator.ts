import { z } from "zod";
import { objectIdString, paginationQueryFields } from "./common.validator.js";

export const productReviewsParamSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    productId: objectIdString("product ID"),
  }),
  query: z.object(paginationQueryFields(50)).optional(),
});

export const productSummaryParamSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    productId: objectIdString("product ID"),
  }),
  query: z.object({}).optional(),
});

export const createReviewSchema = z.object({
  body: z.object({
    productId: objectIdString("product ID"),
    orderId: objectIdString("order ID"),
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().min(3).max(100),
    comment: z.string().trim().min(10).max(1000),
  }),
});

export const updateReviewStatusSchema = z.object({
  params: z.object({
    id: objectIdString("review ID"),
  }),
  body: z.object({
    status: z.enum(["approved", "rejected"]),
  }),
});
