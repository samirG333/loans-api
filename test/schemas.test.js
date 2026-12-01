import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createItemSchema,
  createLoanSchema,
  itemSchema,
  loanIdParamSchema,
  loginSchema,
  numericIdParamSchema,
  updateItemSchema,
} from "../src/schemas.js";

test("createLoanSchema requires itemId and rejects unknown fields like ownerId or role", () => {
  assert.deepEqual(createLoanSchema.parse({ itemId: 2 }), { itemId: 2 });
  assert.equal(createLoanSchema.safeParse({ itemId: 2, ownerId: 1 }).success, false);
  assert.equal(createLoanSchema.safeParse({ itemId: 2, userId: 1 }).success, false);
  assert.equal(createLoanSchema.safeParse({ itemId: "2" }).success, false);
});

test("createItemSchema and updateItemSchema enforce strict fields and total range 1..100", () => {
  assert.deepEqual(createItemSchema.parse({ name: "Camera", total: 1 }), {
    name: "Camera",
    description: "",
    total: 1,
  });
  assert.equal(createItemSchema.safeParse({ name: "   ", total: 1 }).success, false);
  assert.equal(createItemSchema.safeParse({ name: "Camera", total: 0 }).success, false);
  assert.equal(createItemSchema.safeParse({ name: "Camera", total: 101 }).success, false);
  assert.equal(createItemSchema.safeParse({ name: "Camera", total: 1, extra: true }).success, false);

  assert.equal(updateItemSchema.safeParse({}).success, false);
  assert.deepEqual(updateItemSchema.parse({ total: 5 }), { total: 5 });
  assert.equal(updateItemSchema.safeParse({ total: 5, role: "admin" }).success, false);
});

test("itemSchema remains compatible with seed items", () => {
  assert.deepEqual(itemSchema.parse({ id: 1, name: "Projector", total: 2 }), {
    name: "Projector",
    description: "",
    total: 2,
  });
});

test("loginSchema and ID param schemas validate formats strictly", () => {
  assert.deepEqual(loginSchema.parse({ username: "alice", password: "demo-pass" }), {
    username: "alice",
    password: "demo-pass",
  });
  assert.equal(loginSchema.safeParse({ username: "alice", password: "x", role: "admin" }).success, false);

  assert.equal(numericIdParamSchema.parse("42"), 42);
  assert.equal(numericIdParamSchema.safeParse("0").success, false);
  assert.equal(numericIdParamSchema.safeParse("abc").success, false);

  const validHex = "507f1f77bcf86cd799439011";
  assert.equal(loanIdParamSchema.parse(validHex), validHex);
  assert.equal(loanIdParamSchema.safeParse("short-id").success, false);
  assert.equal(loanIdParamSchema.safeParse("zzzzzzzzzzzzzzzzzzzzzzzz").success, false);
});
