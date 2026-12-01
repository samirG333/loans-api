import { z } from "zod";

const id = z.number().int().positive();


export const createLoanSchema = z.object({
  userId: id,
  itemId: id,
});


export const userIdParamSchema = z.coerce.number().int().positive();


export const itemSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(120)
    .refine((name) => name.trim().length > 0, "name nesmí být jen mezery"),
  total: z.number().int().positive(),
});
