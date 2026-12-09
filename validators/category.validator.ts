import { z } from "zod";
import { objectIdString } from "./common.validator.js";

export const categoryIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: objectIdString("category ID"),
  }),
  query: z.object({}).optional(),
});

export const createCategorySchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).optional(),
    image: z.string().url().optional(),
    parentId: objectIdString("parent category ID").optional(),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const updateCategorySchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().trim().max(500).optional(),
      image: z.string().url().optional(),
      parentId: objectIdString("parent category ID").nullable().optional(),
    })
    .refine(
      (data) => Object.values(data).some((value) => value !== undefined),
      { message: "At least one field is required" }
    ),
  params: z.object({
    id: objectIdString("category ID"),
  }),
  query: z.object({}).optional(),
});
