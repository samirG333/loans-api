export function createItemService({ itemRepository, loanRepository }) {
  return {
    async listItems() {
      const [items, loanCounts] = await Promise.all([
        itemRepository.findAll(),
        loanRepository.countGroupedByItem(),
      ]);
      return items.map((item) => ({
        ...item,
        available: item.total - (loanCounts.get(item.id) ?? 0),
      }));
    },
  };
}
