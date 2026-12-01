import { ConflictError, NotFoundError } from "../errors.js";

export function createLoanService({ userRepository, itemRepository, loanRepository }) {
  async function requireUser(userId) {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError(`Uživatel ${userId} neexistuje`);
    return user;
  }

  return {
    async createLoan({ userId, itemId }) {
      await requireUser(userId);

      const item = await itemRepository.findById(itemId);
      if (!item) throw new NotFoundError(`Položka ${itemId} neexistuje`);

      const loanCount = await loanRepository.countByItemId(itemId);
      if (item.total - loanCount <= 0) {
        throw new ConflictError(`Položka ${itemId} není dostupná`);
      }

      // ID přidělí repository, čas určuje server – nikdy klient.
      return loanRepository.create({ userId, itemId, createdAt: new Date() });
    },

    async listUserLoans(userId) {
      await requireUser(userId);
      return loanRepository.findByUserId(userId);
    },
  };
}
