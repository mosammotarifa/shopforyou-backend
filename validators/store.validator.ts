
import { z } from "zod";

export const createStoreSchema = z.object({
  body: z.object({
    name: z.string().trim().min(3).max(100),

    description: z.string().trim().min(10).max(1000),

    email: z.string().email(),

    phone: z.string().trim().min(10).max(20),

    address: z.string().trim().min(5).max(300),

    logo: z.string().url().optional(),

    banner: z.string().url().optional(),
  }),
  params: z.object({}),
  query: z.object({}),
});

export const updateStoreSchema = z.object({
  body: z.object({
    name: z.string().trim().min(3).max(100).optional(),
    description: z.string().trim().min(10).max(1000).optional(),
    email: z.string().email().optional(),
    phone: z.string().trim().min(10).max(20).optional(),
    address: z.string().trim().min(5).max(300).optional(),
    logo: z.string().url().optional(),
    banner: z.string().url().optional(),
  }).refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field is required",
  }),
  params: z.object({}),
  query: z.object({}),
});
