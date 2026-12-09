import { z } from "zod";
import {
  idParamSchema,
  objectIdString,
  paginationQueryFields,
} from "./common.validator.js";

export const sellerOrderIdSchema = idParamSchema("order ID");

export const sellerOrderQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object(paginationQueryFields(50)).optional(),
});

export const updateSellerOrderStatusSchema = z.object({
  params: z.object({
    id: objectIdString("order ID"),
  }),
  body: z.object({
    status: z.enum(["confirmed", "processing", "shipped"]),
  }),
  query: z.object({}).optional(),
});
