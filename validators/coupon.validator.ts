import { z } from "zod";
import {
  idParamSchema,
  objectIdString,
  paginationQueryFields,
} from "./common.validator.js";

export const couponIdSchema = idParamSchema("coupon ID");

export const adminCouponQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object(paginationQueryFields(100)).optional(),
});

export const createCouponSchema = z.object({
  body: z
    .object({
      code: z
        .string()
        .trim()
        .min(3)
        .max(30)
        .transform((value) => value.toUpperCase()),

      description: z.string().trim().min(3).max(200),

      type: z.enum(["percentage", "fixed"]),

      discountValue: z.number().int().positive(),

      minOrderAmount: z.number().int().min(0).default(0),

      maxDiscountAmount: z.number().int().positive().nullable().default(null),

      usageLimit: z.number().int().positive().nullable().default(null),

      perUserLimit: z.number().int().positive().default(1),

      startsAt: z.coerce.date(),

      expiresAt: z.coerce.date(),

      isActive: z.boolean().default(true),
    })
    .refine((data) => data.expiresAt > data.startsAt, {
      message: "Expiry date must be after start date",
      path: ["expiresAt"],
    }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const updateCouponSchema = z.object({
  params: z.object({
    id: objectIdString("coupon ID"),
  }),

  body: z
    .object({
      description: z.string().trim().min(3).max(200).optional(),
      discountValue: z.number().int().positive().optional(),
      minOrderAmount: z.number().int().min(0).optional(),
      maxDiscountAmount: z.number().int().positive().nullable().optional(),
      usageLimit: z.number().int().positive().nullable().optional(),
      perUserLimit: z.number().int().positive().optional(),
      startsAt: z.coerce.date().optional(),
      expiresAt: z.coerce.date().optional(),
      isActive: z.boolean().optional(),
    })
    .refine(
      (data) => Object.values(data).some((value) => value !== undefined),
      "At least one field is required"
    ),
  query: z.object({}).optional(),
});

export const applyCouponSchema = z.object({
  body: z.object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .transform((value) => value.toUpperCase()),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});
