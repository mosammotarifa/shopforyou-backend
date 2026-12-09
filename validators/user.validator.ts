
import { z } from "zod";

export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(50).optional(),
    image: z.string().url().optional(),
    phone: z.string().trim().min(10).max(20).optional(),
  }).refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    { message: "At least one field is required" }
  ),
  params: z.object({}),
  query: z.object({}),
});
