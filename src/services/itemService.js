import { ConflictError, NotFoundError } from "../errors.js";

export function createItemService({ itemRepository, loanRepository }) {
  return {
    async listItems() {
      const [items, activeCounts] = await Promise.all([
        itemRepository.findAll(),
        loanRepository.countActiveGroupedByItem(),
      ]);
      return items.map((item) => ({
        ...item,
        available: item.total - (activeCounts.get(item.id) ?? 0),
      }));
    },

    async getItem(itemId) {
      const item = await itemRepository.findById(itemId);
      if (!item) {
        throw new NotFoundError("Item not found");
      }
      const activeCount = await loanRepository.countActiveByItemId(itemId);
      return {
        ...item,
        available: item.total - activeCount,
      };
    },

    async createItem({ name, description = "", total }) {
      const item = await itemRepository.create({ name, description, total });
      return {
        ...item,
        available: item.total,
      };
    },

    async updateItem(itemId, patch) {
      const existing = await itemRepository.findById(itemId);
      if (!existing) {
        throw new NotFoundError("Item not found");
      }

      const activeCount = await loanRepository.countActiveByItemId(itemId);
      if (patch.total !== undefined && patch.total < activeCount) {
        throw new ConflictError(
          "Cannot reduce total below the number of active loans",
          "TOTAL_BELOW_ACTIVE_LOANS",
        );
      }

      const updated = await itemRepository.update(itemId, patch);
      if (!updated) {
        throw new NotFoundError("Item not found");
      }

      return {
        ...updated,
        available: updated.total - activeCount,
      };
    },

    async listItemLoans(itemId) {
      const item = await itemRepository.findById(itemId);
      if (!item) {
        throw new NotFoundError("Item not found");
      }
      return loanRepository.findByItemId(itemId);
    },
  };
}
