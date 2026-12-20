import { z } from "zod";
import { objectIdString, paginationQueryFields } from "./common.validator.js";

const normalizedSlugField = z
  .string()
  .trim()
  .min(2, "Category slug must be at least 2 characters")
  .max(120)
  .transform((value) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  )
  .refine((value) => value.length >= 2, "Invalid category slug");

export const adminCategoryQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      search: z.string().trim().min(1).max(100).optional(),
      isActive: z.enum(["true", "false"]).optional(),
      ...paginationQueryFields(100),
    })
    .optional(),
});

export const categoryIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: objectIdString("category ID"),
  }),
  query: z.object({}).optional(),
});

export const createCategorySchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(2, "Category name must be at least 2 characters")
      .max(100),
    slug: normalizedSlugField,
    description: z
      .string()
      .trim()
      .min(3, "Description must be at least 3 characters")
      .max(500),
    image: z.string().trim().url("Invalid image URL"),
    parentId: objectIdString("parent category ID").optional(),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const updateCategorySchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      slug: normalizedSlugField.optional(),
      description: z.string().trim().min(3).max(500).optional(),
      image: z.string().trim().url("Invalid image URL").optional(),
      parentId: objectIdString("parent category ID").nullable().optional(),
      isActive: z.boolean().optional(),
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
