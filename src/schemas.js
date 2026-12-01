import { z } from "zod";

const id = z.number().int().positive();

// Tělo POST /loans: JSON čísla, žádné řetězce.
export const createLoanSchema = z.object({
  userId: id,
  itemId: id,
});

// Parametr z URL je vždy řetězec, proto coerce.
export const userIdParamSchema = z.coerce.number().int().positive();

// Položka katalogu – používá ji seed v scripts/init-db.js.
export const itemSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(120)
    .refine((name) => name.trim().length > 0, "name nesmí být jen mezery"),
  total: z.number().int().positive(),
});
