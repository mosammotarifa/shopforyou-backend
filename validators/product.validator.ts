import { z } from "zod";
import { objectIdString } from "./common.validator.js";

export const productIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: objectIdString("product ID"),
  }),
  query: z.object({}).optional(),
});

export const createProductSchema = z.object({
  body: z.object({
    name: z.string().trim().min(3, "Product name must be at least 3 characters").max(150),
    description: z
      .string()
      .trim()
      .min(10, "Description must be at least 10 characters")
      .max(3000),
    categoryId: objectIdString("category ID"),
    images: z.array(z.string().url()).min(1, "At least one image is required").max(10),
    brand: z.string().trim().max(100).optional(),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const createProductVariantSchema = z.object({
  body: z
    .object({
      productId: objectIdString("product ID"),
      sku: z.string().trim().min(3).max(50),
      attributes: z.record(z.string(), z.string()),
      price: z.number().int().positive(),
      discountPrice: z.number().int().positive().optional(),
      stock: z.number().int().min(0),
    })
    .refine(
      (data) =>
        data.discountPrice === undefined || data.discountPrice < data.price,
      {
        message: "Discount price must be lower than regular price",
        path: ["discountPrice"],
      }
    ),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const updateProductVariantSchema = z.object({
  body: z
    .object({
      attributes: z.record(z.string(), z.string()).optional(),
      price: z.number().int().positive().optional(),
      discountPrice: z.number().int().positive().nullable().optional(),
      stock: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
    })
    .refine(
      (data) => Object.values(data).some((value) => value !== undefined),
      { message: "At least one field is required" }
    ),
  params: z.object({
    id: objectIdString("variant ID"),
  }),
  query: z.object({}).optional(),
});

export const updateProductSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(3).max(150).optional(),
      description: z.string().trim().min(10).max(3000).optional(),
      categoryId: objectIdString("category ID").optional(),
      images: z.array(z.string().url()).min(1).max(10).optional(),
      brand: z.string().trim().max(100).optional(),
    })
    .refine(
      (data) => Object.values(data).some((value) => value !== undefined),
      { message: "At least one field is required" }
    ),
  params: z.object({
    id: objectIdString("product ID"),
  }),
  query: z.object({}).optional(),
});
