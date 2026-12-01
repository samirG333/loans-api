import { z } from "zod";

const positiveIntId = z.number().int().positive();

const itemName = z
  .string()
  .min(1)
  .max(120)
  .refine((name) => name.trim().length > 0, "Name cannot be blank");

const itemDescription = z.string().max(1000);

const itemTotal = z.number().int().min(1).max(100);

export const itemSchema = z.object({
  name: itemName,
  description: itemDescription.optional().default(""),
  total: itemTotal,
});

export const loginSchema = z
  .object({
    username: z.string().trim().min(1).max(100),
    password: z.string().min(1).max(200),
  })
  .strict();

export const createItemSchema = z
  .object({
    name: itemName,
    description: itemDescription.optional().default(""),
    total: itemTotal,
  })
  .strict();

export const updateItemSchema = z
  .object({
    name: itemName.optional(),
    description: itemDescription.optional(),
    total: itemTotal.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, "At least one field must be provided");

export const createLoanSchema = z
  .object({
    itemId: positiveIntId,
  })
  .strict();

export const numericIdParamSchema = z
  .string()
  .regex(/^[1-9]\d*$/, "ID must be a positive integer")
  .transform(Number)
  .refine((value) => Number.isSafeInteger(value), "ID is out of range");

export const loanIdParamSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Loan ID must be a 24-character hex string");
