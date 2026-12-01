import assert from "node:assert/strict";
import { test } from "node:test";
import { ConflictError, NotFoundError } from "../src/errors.js";
import { createLoanService } from "../src/services/loanService.js";

function fakeRepositories({ users = [], items = [], loans = [] } = {}) {
  const createCalls = [];
  return {
    createCalls,
    userRepository: {
      findById: async (id) => users.find((u) => u.id === id) ?? null,
    },
    itemRepository: {
      findAll: async () => items,
      findById: async (id) => items.find((i) => i.id === id) ?? null,
    },
    loanRepository: {
      countByItemId: async (itemId) => loans.filter((l) => l.itemId === itemId).length,
      findByUserId: async (userId) => loans.filter((l) => l.userId === userId),
      create: async (loan) => {
        createCalls.push(loan);
        return { id: "loan-new", ...loan };
      },
    },
  };
}

const user = { id: 1, displayName: "Tomáš" };
const lastPiece = { id: 10, name: "Projektor", total: 1 };

test("createLoan: poslední kus je půjčený → ConflictError a create se nezavolá", async () => {
  const repos = fakeRepositories({
    users: [user],
    items: [lastPiece],
    loans: [{ id: "loan-1", userId: 1, itemId: 10, createdAt: new Date() }],
  });
  const loanService = createLoanService(repos);

  await assert.rejects(loanService.createLoan({ userId: 1, itemId: 10 }), ConflictError);
  assert.equal(repos.createCalls.length, 0);
});

test("createLoan: neexistující uživatel → NotFoundError a create se nezavolá", async () => {
  const repos = fakeRepositories({ items: [lastPiece] });
  const loanService = createLoanService(repos);

  await assert.rejects(loanService.createLoan({ userId: 99, itemId: 10 }), NotFoundError);
  assert.equal(repos.createCalls.length, 0);
});

test("createLoan: volný kus → výpůjčka s createdAt od serveru", async () => {
  const repos = fakeRepositories({ users: [user], items: [lastPiece] });
  const loanService = createLoanService(repos);

  const before = Date.now();
  const loan = await loanService.createLoan({ userId: 1, itemId: 10 });

  assert.equal(repos.createCalls.length, 1);
  assert.equal(loan.userId, 1);
  assert.equal(loan.itemId, 10);
  assert.ok(loan.createdAt instanceof Date);
  assert.ok(loan.createdAt.getTime() >= before);
});
