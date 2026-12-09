
import { z } from "zod";

const addressFields = {
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  division: z.string().trim().min(2).max(100),
  district: z.string().trim().min(2).max(100),
  area: z.string().trim().min(2).max(100),
  streetAddress: z.string().trim().min(5).max(250),
  postalCode: z.string().trim().max(20).optional(),
  label: z.enum(["home", "office", "other"]),
  isDefault: z.boolean().default(false),
};

export const createAddressSchema = z.object({
  body: z.object(addressFields),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const updateAddressSchema = z.object({
  body: z.object({
    ...addressFields,
  }).partial().refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    "Provide at least one field to update"
  ),
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid address ID"),
  }),
  query: z.object({}).optional(),
});

export const addressIdSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid address ID"),
  }),
  query: z.object({}).optional(),
});
