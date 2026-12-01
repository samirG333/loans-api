import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

test("hashPassword and verifyPassword accept the matching password", async () => {
  const hash = await hashPassword("demo-pass");

  assert.ok(hash.startsWith("scrypt$"));
  assert.equal(await verifyPassword("demo-pass", hash), true);
  assert.equal(await verifyPassword("wrong-pass", hash), false);
});

test("hashPassword generates a unique salt for the same password", async () => {
  const first = await hashPassword("demo-pass");
  const second = await hashPassword("demo-pass");

  assert.notEqual(first, second);
  assert.equal(await verifyPassword("demo-pass", first), true);
  assert.equal(await verifyPassword("demo-pass", second), true);
});

test("verifyPassword rejects malformed or empty inputs safely", async () => {
  assert.equal(await verifyPassword("demo-pass", "not-a-valid-hash"), false);
  assert.equal(await verifyPassword("demo-pass", "scrypt$abc$nothex"), false);
  assert.equal(await verifyPassword("", "scrypt$abc$def"), false);
  assert.equal(await verifyPassword(null, "scrypt$abc$def"), false);
});

test("hashPassword rejects empty or non-string passwords", async () => {
  await assert.rejects(hashPassword(""), TypeError);
  await assert.rejects(hashPassword(null), TypeError);
});
