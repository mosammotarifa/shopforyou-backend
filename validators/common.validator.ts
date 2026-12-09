import { z } from "zod";

export const objectIdString = (label: string) =>
  z.string().regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label}`);

export const idParamSchema = (label: string) =>
  z.object({
    body: z.object({}).optional(),
    params: z.object({
      id: objectIdString(label),
    }),
    query: z.object({}).optional(),
  });

export const paginationQueryFields = (maxLimit = 50) => ({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(maxLimit).default(10),
});
