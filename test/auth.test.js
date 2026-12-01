import assert from "node:assert/strict";
import { test } from "node:test";
import { signToken, verifyToken } from "../src/auth/jwt.js";
import { createAuthenticate, requireRole } from "../src/auth/middleware.js";
import { hashPassword } from "../src/auth/password.js";
import { ForbiddenError, UnauthorizedError } from "../src/errors.js";
import { createAuthService } from "../src/services/authService.js";

const SECRET = "test-jwt-secret";

test("signToken and verifyToken validate signature and expiration", () => {
  const token = signToken(
    { sub: 1, displayName: "Alice", role: "editor" },
    { secret: SECRET, expiresInSeconds: 60, nowSeconds: 1000 },
  );

  const valid = verifyToken(token, { secret: SECRET, nowSeconds: 1030 });
  assert.equal(valid.sub, 1);
  assert.equal(valid.role, "editor");
  assert.equal(valid.exp, 1060);

  assert.equal(verifyToken(token, { secret: SECRET, nowSeconds: 1060 }), null);
  assert.equal(verifyToken(token, { secret: "wrong-secret", nowSeconds: 1030 }), null);

  const [h, p, s] = token.split(".");
  const tamperedPayload = Buffer.from(
    JSON.stringify({ sub: 1, displayName: "Alice", role: "admin", iat: 1000, exp: 1060 }),
  ).toString("base64url");
  assert.equal(verifyToken(`${h}.${tamperedPayload}.${s}`, { secret: SECRET, nowSeconds: 1030 }), null);
});

test("authService.login issues JWT for valid credentials and hides passwordHash", async () => {
  const passwordHash = await hashPassword("demo-pass");
  const authService = createAuthService({
    userRepository: {
      findByUsername: async (u) =>
        u === "alice"
          ? { id: 1, username: "alice", displayName: "Alice", role: "editor", passwordHash }
          : null,
      findById: async (id) =>
        id === 1 ? { id: 1, displayName: "Alice", role: "editor" } : null,
    },
    jwtSecret: SECRET,
    jwtExpiresInSeconds: 900,
  });

  const result = await authService.login({ username: "alice", password: "demo-pass" });
  assert.equal(result.tokenType, "Bearer");
  assert.equal(result.expiresIn, 900);
  assert.deepEqual(result.user, { id: 1, displayName: "Alice", role: "editor" });
  assert.equal("passwordHash" in result.user, false);

  const decoded = verifyToken(result.accessToken, { secret: SECRET });
  assert.equal(decoded.sub, 1);
  assert.equal(decoded.role, "editor");

  await assert.rejects(
    authService.login({ username: "alice", password: "wrong" }),
    UnauthorizedError,
  );
  await assert.rejects(
    authService.login({ username: "unknown", password: "demo-pass" }),
    UnauthorizedError,
  );
});

test("authenticate accepts valid Bearer token and rejects missing or invalid tokens", () => {
  const authenticate = createAuthenticate({ jwtSecret: SECRET });
  const token = signToken(
    { sub: 2, displayName: "Bob", role: "editor" },
    { secret: SECRET, expiresInSeconds: 900 },
  );

  const req = { headers: { authorization: `Bearer ${token}` } };
  let calledNext = false;
  authenticate(req, {}, () => {
    calledNext = true;
  });

  assert.equal(calledNext, true);
  assert.deepEqual(req.user, { id: 2, displayName: "Bob", role: "editor" });

  assert.throws(
    () => authenticate({ headers: {}, query: { token } }, {}, () => {}),
    UnauthorizedError,
  );
  assert.throws(
    () => authenticate({ headers: { authorization: `Basic ${token}` } }, {}, () => {}),
    UnauthorizedError,
  );
  assert.throws(
    () => authenticate({ headers: { authorization: "Bearer invalid.token.here" } }, {}, () => {}),
    UnauthorizedError,
  );
});

test("requireRole allows matching roles and rejects forbidden roles with 403", () => {
  const adminOnly = requireRole("admin");
  let calledNext = false;

  adminOnly({ user: { id: 4, displayName: "Admin", role: "admin" } }, {}, () => {
    calledNext = true;
  });
  assert.equal(calledNext, true);

  assert.throws(
    () => adminOnly({ user: { id: 1, displayName: "Alice", role: "editor" } }, {}, () => {}),
    ForbiddenError,
  );
  assert.throws(() => adminOnly({}, {}, () => {}), UnauthorizedError);
});
