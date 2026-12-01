import assert from "node:assert/strict";
import { test } from "node:test";
import { ConflictError, NotFoundError } from "../src/errors.js";
import { createAuditService } from "../src/services/auditService.js";
import { createLoanService } from "../src/services/loanService.js";

const ALICE = { id: 1, displayName: "Alice", role: "editor" };
const BOB = { id: 2, displayName: "Bob", role: "editor" };
const ADMIN = { id: 4, displayName: "Admin", role: "admin" };
const LAST_ITEM = { id: 10, name: "Camera", description: "4K", total: 1 };
const LOAN_ID_1 = "507f1f77bcf86cd799439011";
const MISSING_LOAN_ID = "507f1f77bcf86cd799439099";

function createFakeDeps({
  users = [ALICE, BOB, ADMIN],
  items = [LAST_ITEM],
  loans = [],
  auditEvents = [],
  failAudit = false,
} = {}) {
  const storedLoans = loans.map((loan) => ({ ...loan }));
  const storedAudit = auditEvents.map((event) => ({ ...event }));
  const createCalls = [];
  const loggedErrors = [];
  let loanSeq = storedLoans.length + 1;

  const userRepository = {
    findById: async (id) => users.find((u) => u.id === id) ?? null,
  };

  const itemRepository = {
    findById: async (id) => items.find((i) => i.id === id) ?? null,
  };

  const loanRepository = {
    createIfAvailable: async ({ ownerId, itemId, total }) => {
      createCalls.push({ ownerId, itemId, total });
      const activeCount = storedLoans.filter(
        (l) => l.itemId === itemId && l.status === "active",
      ).length;
      if (activeCount >= total) {
        return { status: "unavailable" };
      }
      const id = String(loanSeq++).padStart(24, "0");
      const loan = {
        id,
        itemId,
        ownerId,
        status: "active",
        createdAt: new Date(),
      };
      storedLoans.push(loan);
      return { status: "created", loan };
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
    findByOwner: async (ownerId) => storedLoans.filter((l) => l.ownerId === ownerId),
  };

  const auditRepository = {
    append: async ({ loanId, actorId, action }) => {
      if (failAudit) {
        throw new Error("Audit database offline");
      }
      const event = {
        id: String(storedAudit.length + 1).padStart(24, "a"),
        loanId,
        actorId,
        action,
        at: new Date(),
      };
      storedAudit.push(event);
      return event;
    },
    findByLoanId: async (loanId) => storedAudit.filter((e) => e.loanId === loanId),
  };

  const logger = {
    error: (...args) => loggedErrors.push(args),
  };

  return {
    userRepository,
    itemRepository,
    loanRepository,
    auditRepository,
    logger,
    createCalls,
    storedLoans,
    storedAudit,
    loggedErrors,
  };
}

test("createLoan rejects with ConflictError when total is reached and records no audit", async () => {
  const deps = createFakeDeps({
    loans: [
      { id: LOAN_ID_1, itemId: 10, ownerId: 1, status: "active", createdAt: new Date() },
    ],
  });
  const loanService = createLoanService(deps);

  await assert.rejects(
    loanService.createLoan({ ownerId: 2, itemId: 10 }),
    (err) => err instanceof ConflictError && err.code === "ITEM_UNAVAILABLE",
  );
  assert.equal(deps.storedLoans.length, 1);
  assert.equal(deps.storedAudit.length, 0);
});

test("createLoan succeeds when available and writes loan.created audit event", async () => {
  const deps = createFakeDeps();
  const loanService = createLoanService(deps);

  const loan = await loanService.createLoan({ ownerId: 1, itemId: 10 });
  assert.equal(loan.ownerId, 1);
  assert.equal(loan.itemId, 10);
  assert.equal(loan.status, "active");
  assert.equal(deps.storedAudit.length, 1);
  assert.equal(deps.storedAudit[0].action, "loan.created");
  assert.equal(deps.storedAudit[0].actorId, 1);
  assert.equal(deps.storedAudit[0].loanId, loan.id);
});

test("createLoan still succeeds if audit append fails and logs the error", async () => {
  const deps = createFakeDeps({ failAudit: true });
  const loanService = createLoanService(deps);

  const loan = await loanService.createLoan({ ownerId: 1, itemId: 10 });
  assert.equal(loan.status, "active");
  assert.equal(deps.loggedErrors.length, 1);
});

test("getLoan and audit return identical 404 for foreign and non-existent loans", async () => {
  const deps = createFakeDeps({
    loans: [
      { id: LOAN_ID_1, itemId: 10, ownerId: 1, status: "active", createdAt: new Date() },
    ],
    auditEvents: [
      { id: "aaaaaaaaaaaaaaaaaaaaaaaa", loanId: LOAN_ID_1, actorId: 1, action: "loan.created", at: new Date() },
    ],
  });
  const loanService = createLoanService(deps);
  const auditService = createAuditService(deps);

  let foreignError;
  let missingError;
  try {
    await loanService.getLoan(LOAN_ID_1, BOB);
  } catch (err) {
    foreignError = err;
  }
  try {
    await loanService.getLoan(MISSING_LOAN_ID, BOB);
  } catch (err) {
    missingError = err;
  }

  assert.ok(foreignError instanceof NotFoundError);
  assert.ok(missingError instanceof NotFoundError);
  assert.equal(foreignError.status, missingError.status);
  assert.equal(foreignError.code, missingError.code);
  assert.equal(foreignError.message, missingError.message);

  await assert.rejects(auditService.listLoanAudit(LOAN_ID_1, BOB), NotFoundError);
  const adminAudit = await auditService.listLoanAudit(LOAN_ID_1, ADMIN);
  assert.equal(adminAudit.length, 1);
});

test("returnLoan transitions active -> returned once and rejects repeated return with 409", async () => {
  const deps = createFakeDeps({
    loans: [
      { id: LOAN_ID_1, itemId: 10, ownerId: 1, status: "active", createdAt: new Date() },
    ],
  });
  const loanService = createLoanService(deps);

  await assert.rejects(loanService.returnLoan(LOAN_ID_1, BOB), NotFoundError);

  const returned = await loanService.returnLoan(LOAN_ID_1, ALICE);
  assert.equal(returned.status, "returned");
  assert.equal(deps.storedAudit.length, 1);
  assert.equal(deps.storedAudit[0].action, "loan.returned");

  await assert.rejects(
    loanService.returnLoan(LOAN_ID_1, ALICE),
    (err) => err instanceof ConflictError && err.code === "ALREADY_RETURNED",
  );
  assert.equal(deps.storedAudit.length, 1);
});
