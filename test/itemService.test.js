import assert from "node:assert/strict";
import { test } from "node:test";
import { ConflictError, NotFoundError } from "../src/errors.js";
import { createItemService } from "../src/services/itemService.js";

function createFakeItemDeps({ items = [], loans = [] } = {}) {
  const storedItems = items.map((item) => ({ ...item }));
  let nextId = storedItems.length + 1;

  return {
    itemRepository: {
      findAll: async () => storedItems.map((item) => ({ ...item })),
      findById: async (id) => storedItems.find((item) => item.id === id) ?? null,
      create: async ({ name, description, total }) => {
        const created = { id: nextId++, name, description, total };
        storedItems.push(created);
        return created;
      },
      update: async (id, patch) => {
        const index = storedItems.findIndex((item) => item.id === id);
        if (index === -1) return null;
        storedItems[index] = { ...storedItems[index], ...patch };
        return storedItems[index];
      },
    },
    loanRepository: {
      countActiveByItemId: async (itemId) =>
        loans.filter((loan) => loan.itemId === itemId && loan.status === "active").length,
      countActiveGroupedByItem: async () => {
        const counts = new Map();
        for (const loan of loans) {
          if (loan.status === "active") {
            counts.set(loan.itemId, (counts.get(loan.itemId) ?? 0) + 1);
          }
        }
        return counts;
      },
      findByItemId: async (itemId) => loans.filter((loan) => loan.itemId === itemId),
    },
  };
}

test("itemService computes availability from active loans only", async () => {
  const service = createItemService(
    createFakeItemDeps({
      items: [{ id: 1, name: "Projector", description: "HD", total: 3 }],
      loans: [
        { id: "507f1f77bcf86cd799439011", itemId: 1, ownerId: 1, status: "active" },
        { id: "507f1f77bcf86cd799439012", itemId: 1, ownerId: 2, status: "returned" },
      ],
    }),
  );

  const items = await service.listItems();
  assert.equal(items[0].available, 2);

  const single = await service.getItem(1);
  assert.equal(single.available, 2);
});

test("itemService.updateItem rejects reducing total below active loan count", async () => {
  const service = createItemService(
    createFakeItemDeps({
      items: [{ id: 1, name: "Projector", description: "", total: 3 }],
      loans: [
        { id: "507f1f77bcf86cd799439011", itemId: 1, ownerId: 1, status: "active" },
        { id: "507f1f77bcf86cd799439012", itemId: 1, ownerId: 2, status: "active" },
      ],
    }),
  );

  await assert.rejects(service.updateItem(1, { total: 1 }), ConflictError);

  const updated = await service.updateItem(1, { total: 2 });
  assert.equal(updated.total, 2);
  assert.equal(updated.available, 0);
});

test("itemService throws NotFoundError for missing item", async () => {
  const service = createItemService(createFakeItemDeps());

  await assert.rejects(service.getItem(99), NotFoundError);
  await assert.rejects(service.updateItem(99, { name: "New" }), NotFoundError);
  await assert.rejects(service.listItemLoans(99), NotFoundError);
});
