import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/auth/password.js";

const JWT_SECRET = "test-http-jwt-secret";
const MISSING_LOAN_ID = "507f1f77bcf86cd799439099";

const demoPasswordHash = await hashPassword("demo-pass");

function createFakeStore({ items, healthChecks } = {}) {
  const users = [
    { id: 1, username: "alice", displayName: "Alice", role: "editor", passwordHash: demoPasswordHash },
    { id: 2, username: "bob", displayName: "Bob", role: "editor", passwordHash: demoPasswordHash },
    { id: 3, username: "viewer", displayName: "Viewer", role: "viewer", passwordHash: demoPasswordHash },
    { id: 4, username: "admin", displayName: "Admin", role: "admin", passwordHash: demoPasswordHash },
  ];

  const storedItems = (
    items ?? [
      { id: 1, name: "Camera", description: "4K mirrorless camera", total: 1 },
      { id: 2, name: "Tripod", description: "Carbon tripod", total: 2 },
    ]
  ).map((item) => ({ ...item }));

  const storedLoans = [];
  const storedAudit = [];
  const loggedErrors = [];
  let nextItemId = Math.max(0, ...storedItems.map((i) => i.id)) + 1;
  let nextLoanSeq = 1;
  let nextAuditSeq = 1;
  let timeOffsetMs = 0;

  function nextTimestamp() {
    const ts = new Date(Date.UTC(2026, 0, 1, 10, 0, 0) + timeOffsetMs);
    timeOffsetMs += 1000;
    return ts;
  }

  const userRepository = {
    findById: async (id) => {
      const user = users.find((u) => u.id === id);
      if (!user) {
        return null;
      }
      return { id: user.id, displayName: user.displayName, role: user.role };
    },
    findByUsername: async (username) => {
      const user = users.find((u) => u.username === username);
      return user ? { ...user } : null;
    },
  };

  const itemRepository = {
    findAll: async () => storedItems.map((item) => ({ ...item })),
    findById: async (id) => {
      const item = storedItems.find((i) => i.id === id);
      return item ? { ...item } : null;
    },
    create: async ({ name, description, total }) => {
      const item = { id: nextItemId++, name, description, total };
      storedItems.push(item);
      return { ...item };
    },
    update: async (id, patch) => {
      const item = storedItems.find((i) => i.id === id);
      if (!item) {
        return null;
      }
      if (patch.name !== undefined) {
        item.name = patch.name;
      }
      if (patch.description !== undefined) {
        item.description = patch.description;
      }
      if (patch.total !== undefined) {
        item.total = patch.total;
      }
      return { ...item };
    },
  };

  const loanRepository = {
    createIfAvailable: async ({ ownerId, itemId, total }) => {
      const activeCount = storedLoans.filter((l) => l.itemId === itemId && l.status === "active").length;
      if (activeCount >= total) {
        return { status: "unavailable" };
      }
      const id = String(nextLoanSeq++).padStart(24, "0");
      const loan = {
        id,
        itemId,
        ownerId,
        status: "active",
        createdAt: nextTimestamp(),
      };
      storedLoans.push(loan);
      return { status: "created", loan: { ...loan } };
    },
    markReturned: async (id) => {
      const loan = storedLoans.find((l) => l.id === id);
      if (!loan || loan.status !== "active") {
        return null;
      }
      loan.status = "returned";
      return { ...loan };
    },
    findById: async (id) => {
      const loan = storedLoans.find((l) => l.id === id);
      return loan ? { ...loan } : null;
    },
    findByOwner: async (ownerId) =>
      storedLoans
        .filter((l) => l.ownerId === ownerId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((l) => ({ ...l })),
    findByItemId: async (itemId) =>
      storedLoans
        .filter((l) => l.itemId === itemId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((l) => ({ ...l })),
    countActiveByItemId: async (itemId) =>
      storedLoans.filter((l) => l.itemId === itemId && l.status === "active").length,
    countActiveGroupedByItem: async () => {
      const counts = new Map();
      for (const loan of storedLoans) {
        if (loan.status === "active") {
          counts.set(loan.itemId, (counts.get(loan.itemId) ?? 0) + 1);
        }
      }
      return counts;
    },
  };

  const auditRepository = {
    append: async ({ loanId, actorId, action }) => {
      const event = {
        id: String(nextAuditSeq++).padStart(24, "a"),
        loanId,
        actorId,
        action,
        at: nextTimestamp(),
      };
      storedAudit.push(event);
      return { ...event };
    },
    findByLoanId: async (loanId) =>
      storedAudit
        .filter((e) => e.loanId === loanId)
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .map((e) => ({ ...e })),
  };

  const logger = {
    error: (...args) => loggedErrors.push(args),
  };

  return {
    userRepository,
    itemRepository,
    loanRepository,
    auditRepository,
    healthChecks: healthChecks ?? {
      postgres: async () => {},
      mongo: async () => {},
    },
    jwtSecret: JWT_SECRET,
    jwtExpiresInSeconds: 900,
    logger,
    loggedErrors,
  };
}

async function withServer(options, fn) {
  const store = createFakeStore(options);
  const app = createApp(store);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function request(method, path, { token, body, rawBody, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (token) {
      reqHeaders.authorization = `Bearer ${token}`;
    }
    let payload;
    if (rawBody !== undefined) {
      reqHeaders["content-type"] = reqHeaders["content-type"] ?? "application/json";
      payload = rawBody;
    } else if (body !== undefined) {
      reqHeaders["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: payload,
    });
    const text = await res.text();
    return {
      status: res.status,
      body: text ? JSON.parse(text) : null,
    };
  }

  async function loginAs(username, password = "demo-pass") {
    const res = await request("POST", "/auth/login", { body: { username, password } });
    assert.equal(res.status, 200);
    return res.body.accessToken;
  }

  try {
    await fn({ request, loginAs, store });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test("public /health and /auth/login work without authentication", async () => {
  await withServer({}, async ({ request }) => {
    const health = await request("GET", "/health");
    assert.equal(health.status, 200);
    assert.deepEqual(health.body, { status: "ok", postgres: "ok", mongo: "ok" });

    const validLogin = await request("POST", "/auth/login", {
      body: { username: "alice", password: "demo-pass" },
    });
    assert.equal(validLogin.status, 200);
    assert.equal(validLogin.body.tokenType, "Bearer");
    assert.equal(validLogin.body.expiresIn, 900);
    assert.equal(typeof validLogin.body.accessToken, "string");
    assert.deepEqual(validLogin.body.user, { id: 1, displayName: "Alice", role: "editor" });
    assert.equal("passwordHash" in validLogin.body.user, false);

    const wrongPass = await request("POST", "/auth/login", {
      body: { username: "alice", password: "wrong-password" },
    });
    assert.equal(wrongPass.status, 401);
    assert.equal(wrongPass.body.error.code, "UNAUTHORIZED");

    const unknownUser = await request("POST", "/auth/login", {
      body: { username: "nobody", password: "demo-pass" },
    });
    assert.equal(unknownUser.status, 401);
    assert.equal(unknownUser.body.error.code, "UNAUTHORIZED");
  });

  await withServer(
    {
      healthChecks: {
        postgres: async () => {},
        mongo: async () => {
          throw new Error("mongo down");
        },
      },
    },
    async ({ request }) => {
      const health = await request("GET", "/health");
      assert.equal(health.status, 503);
      assert.deepEqual(health.body, { status: "error", postgres: "ok", mongo: "error" });
    },
  );
});

test("unauthenticated requests are rejected with 401", async () => {
  await withServer({}, async ({ request, loginAs }) => {
    const aliceToken = await loginAs("alice");

    const noHeader = await request("GET", "/items");
    assert.equal(noHeader.status, 401);
    assert.equal(noHeader.body.error.code, "UNAUTHORIZED");

    const meNoHeader = await request("GET", "/auth/me");
    assert.equal(meNoHeader.status, 401);
    assert.equal(meNoHeader.body.error.code, "UNAUTHORIZED");

    const invalidToken = await request("GET", "/items", { token: "invalid.jwt.token" });
    assert.equal(invalidToken.status, 401);
    assert.equal(invalidToken.body.error.code, "UNAUTHORIZED");

    const queryToken = await request("GET", `/items?token=${encodeURIComponent(aliceToken)}`);
    assert.equal(queryToken.status, 401);
    assert.equal(queryToken.body.error.code, "UNAUTHORIZED");
  });
});

test("forbidden roles are rejected with 403", async () => {
  await withServer({}, async ({ request, loginAs }) => {
    const aliceToken = await loginAs("alice");
    const viewerToken = await loginAs("viewer");
    const adminToken = await loginAs("admin");

    const created = await request("POST", "/loans", { token: aliceToken, body: { itemId: 1 } });
    assert.equal(created.status, 201);
    const loanId = created.body.id;

    const viewerCreateLoan = await request("POST", "/loans", {
      token: viewerToken,
      body: { itemId: 2 },
    });
    assert.equal(viewerCreateLoan.status, 403);
    assert.equal(viewerCreateLoan.body.error.code, "FORBIDDEN");

    const editorCreateItem = await request("POST", "/items", {
      token: aliceToken,
      body: { name: "Lens", total: 2 },
    });
    assert.equal(editorCreateItem.status, 403);
    assert.equal(editorCreateItem.body.error.code, "FORBIDDEN");

    const editorPatchItem = await request("PATCH", "/items/1", {
      token: aliceToken,
      body: { name: "Updated" },
    });
    assert.equal(editorPatchItem.status, 403);
    assert.equal(editorPatchItem.body.error.code, "FORBIDDEN");

    const editorItemLoans = await request("GET", "/items/1/loans", { token: aliceToken });
    assert.equal(editorItemLoans.status, 403);
    assert.equal(editorItemLoans.body.error.code, "FORBIDDEN");

    const adminCreateLoan = await request("POST", "/loans", {
      token: adminToken,
      body: { itemId: 2 },
    });
    assert.equal(adminCreateLoan.status, 403);
    assert.equal(adminCreateLoan.body.error.code, "FORBIDDEN");

    const adminReturnLoan = await request("POST", `/loans/${loanId}/return`, {
      token: adminToken,
    });
    assert.equal(adminReturnLoan.status, 403);
    assert.equal(adminReturnLoan.body.error.code, "FORBIDDEN");

    const adminListOwnLoans = await request("GET", "/loans", { token: adminToken });
    assert.equal(adminListOwnLoans.status, 403);
    assert.equal(adminListOwnLoans.body.error.code, "FORBIDDEN");
  });
});

test("invalid inputs and unknown routes return expected 400 and 404 errors", async () => {
  await withServer({}, async ({ request, loginAs }) => {
    const aliceToken = await loginAs("alice");
    const adminToken = await loginAs("admin");

    const unknownField = await request("POST", "/loans", {
      token: aliceToken,
      body: { itemId: 1, ownerId: 2 },
    });
    assert.equal(unknownField.status, 400);
    assert.equal(unknownField.body.error.code, "VALIDATION_ERROR");

    const badLoanId = await request("GET", "/loans/not-a-hex-id", { token: aliceToken });
    assert.equal(badLoanId.status, 400);
    assert.equal(badLoanId.body.error.code, "VALIDATION_ERROR");

    const badItemId = await request("GET", "/items/abc", { token: aliceToken });
    assert.equal(badItemId.status, 400);
    assert.equal(badItemId.body.error.code, "VALIDATION_ERROR");

    const emptyPatch = await request("PATCH", "/items/1", {
      token: adminToken,
      body: {},
    });
    assert.equal(emptyPatch.status, 400);
    assert.equal(emptyPatch.body.error.code, "VALIDATION_ERROR");

    const invalidJson = await request("POST", "/loans", {
      token: aliceToken,
      rawBody: '{"itemId": ',
    });
    assert.equal(invalidJson.status, 400);
    assert.deepEqual(invalidJson.body, {
      error: { code: "VALIDATION_ERROR", message: "Request body is not valid JSON" },
    });

    const missingRoute = await request("GET", "/does-not-exist");
    assert.equal(missingRoute.status, 404);
    assert.deepEqual(missingRoute.body, {
      error: { code: "NOT_FOUND", message: "GET /does-not-exist not found" },
    });
  });
});

test("foreign and non-existent loans return identical 404 responses", async () => {
  await withServer({}, async ({ request, loginAs }) => {
    const aliceToken = await loginAs("alice");
    const bobToken = await loginAs("bob");

    const created = await request("POST", "/loans", { token: aliceToken, body: { itemId: 1 } });
    assert.equal(created.status, 201);
    const aliceLoanId = created.body.id;

    const foreignGet = await request("GET", `/loans/${aliceLoanId}`, { token: bobToken });
    const missingGet = await request("GET", `/loans/${MISSING_LOAN_ID}`, { token: bobToken });
    assert.equal(foreignGet.status, 404);
    assert.equal(missingGet.status, 404);
    assert.deepEqual(foreignGet.body, missingGet.body);
    assert.equal(foreignGet.body.error.code, "NOT_FOUND");

    const foreignReturn = await request("POST", `/loans/${aliceLoanId}/return`, { token: bobToken });
    const missingReturn = await request("POST", `/loans/${MISSING_LOAN_ID}/return`, { token: bobToken });
    assert.equal(foreignReturn.status, 404);
    assert.equal(missingReturn.status, 404);
    assert.deepEqual(foreignReturn.body, missingReturn.body);

    const foreignAudit = await request("GET", `/loans/${aliceLoanId}/audit`, { token: bobToken });
    const missingAudit = await request("GET", `/loans/${MISSING_LOAN_ID}/audit`, { token: bobToken });
    assert.equal(foreignAudit.status, 404);
    assert.equal(missingAudit.status, 404);
    assert.deepEqual(foreignAudit.body, missingAudit.body);
  });
});

test("full editor flow: login, me, items, loan, conflict, return, double return, audit", async () => {
  await withServer({}, async ({ request, loginAs }) => {
    const aliceToken = await loginAs("alice");

    const me = await request("GET", "/auth/me", { token: aliceToken });
    assert.equal(me.status, 200);
    assert.deepEqual(me.body, { id: 1, displayName: "Alice", role: "editor" });

    const items = await request("GET", "/items", { token: aliceToken });
    assert.equal(items.status, 200);
    assert.equal(items.body.length, 2);
    assert.equal(items.body[0].available, 1);

    const itemDetail = await request("GET", "/items/1", { token: aliceToken });
    assert.equal(itemDetail.status, 200);
    assert.equal(itemDetail.body.name, "Camera");
    assert.equal(itemDetail.body.available, 1);

    const createdLoan = await request("POST", "/loans", {
      token: aliceToken,
      body: { itemId: 1 },
    });
    assert.equal(createdLoan.status, 201);
    assert.equal(createdLoan.body.itemId, 1);
    assert.equal(createdLoan.body.ownerId, 1);
    assert.equal(createdLoan.body.status, "active");
    const loanId = createdLoan.body.id;

    const ownLoans = await request("GET", "/loans", { token: aliceToken });
    assert.equal(ownLoans.status, 200);
    assert.equal(ownLoans.body.length, 1);
    assert.equal(ownLoans.body[0].id, loanId);

    const exceeded = await request("POST", "/loans", {
      token: aliceToken,
      body: { itemId: 1 },
    });
    assert.equal(exceeded.status, 409);
    assert.equal(exceeded.body.error.code, "ITEM_UNAVAILABLE");

    const returned = await request("POST", `/loans/${loanId}/return`, { token: aliceToken });
    assert.equal(returned.status, 200);
    assert.equal(returned.body.status, "returned");

    const secondReturn = await request("POST", `/loans/${loanId}/return`, { token: aliceToken });
    assert.equal(secondReturn.status, 409);
    assert.equal(secondReturn.body.error.code, "ALREADY_RETURNED");

    const audit = await request("GET", `/loans/${loanId}/audit`, { token: aliceToken });
    assert.equal(audit.status, 200);
    assert.equal(audit.body.length, 2);
    assert.deepEqual(
      audit.body.map((event) => event.action),
      ["loan.created", "loan.returned"],
    );
    assert.ok(new Date(audit.body[0].at).getTime() <= new Date(audit.body[1].at).getTime());
  });
});

test("admin flow: create item, reject total below active loans, list item loans, read foreign loan and audit", async () => {
  await withServer({}, async ({ request, loginAs }) => {
    const adminToken = await loginAs("admin");
    const aliceToken = await loginAs("alice");
    const bobToken = await loginAs("bob");

    const createdItem = await request("POST", "/items", {
      token: adminToken,
      body: { name: "Microphone", description: "USB condenser mic", total: 2 },
    });
    assert.equal(createdItem.status, 201);
    assert.equal(createdItem.body.name, "Microphone");
    assert.equal(createdItem.body.available, 2);
    const itemId = createdItem.body.id;

    const aliceLoan = await request("POST", "/loans", { token: aliceToken, body: { itemId } });
    const bobLoan = await request("POST", "/loans", { token: bobToken, body: { itemId } });
    assert.equal(aliceLoan.status, 201);
    assert.equal(bobLoan.status, 201);

    const reduceTooLow = await request("PATCH", `/items/${itemId}`, {
      token: adminToken,
      body: { total: 1 },
    });
    assert.equal(reduceTooLow.status, 409);
    assert.equal(reduceTooLow.body.error.code, "TOTAL_BELOW_ACTIVE_LOANS");

    const validPatch = await request("PATCH", `/items/${itemId}`, {
      token: adminToken,
      body: { total: 3, description: "Updated description" },
    });
    assert.equal(validPatch.status, 200);
    assert.equal(validPatch.body.total, 3);
    assert.equal(validPatch.body.available, 1);

    const itemLoans = await request("GET", `/items/${itemId}/loans`, { token: adminToken });
    assert.equal(itemLoans.status, 200);
    assert.equal(itemLoans.body.length, 2);

    const adminReadLoan = await request("GET", `/loans/${aliceLoan.body.id}`, { token: adminToken });
    assert.equal(adminReadLoan.status, 200);
    assert.equal(adminReadLoan.body.id, aliceLoan.body.id);
    assert.equal(adminReadLoan.body.ownerId, 1);

    const adminReadAudit = await request("GET", `/loans/${aliceLoan.body.id}/audit`, {
      token: adminToken,
    });
    assert.equal(adminReadAudit.status, 200);
    assert.equal(adminReadAudit.body.length, 1);
    assert.equal(adminReadAudit.body[0].action, "loan.created");
  });
});
