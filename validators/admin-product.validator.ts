import { z } from "zod";
import { idParamSchema, objectIdString } from "./common.validator.js";

export const adminProductIdSchema = idParamSchema("product ID");

export const rejectProductSchema = z.object({
  params: z.object({
    id: objectIdString("product ID"),
  }),
  body: z.object({
    reason: z
      .string()
      .trim()
      .min(3, "A rejection reason is required")
      .max(500),
  }),
  query: z.object({}).optional(),
});
