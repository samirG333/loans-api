import { ConflictError, NotFoundError } from "../errors.js";
import { createAuditService } from "./auditService.js";

export function createLoanService({
  userRepository,
  itemRepository,
  loanRepository,
  auditRepository,
  auditService,
  logger,
}) {
  const audit =
    auditService ?? createAuditService({ auditRepository, loanRepository, logger });

  async function requireUser(userId) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError("User not found");
    }
    return user;
  }

  return {
    async createLoan({ ownerId, itemId }) {
      await requireUser(ownerId);

      const item = await itemRepository.findById(itemId);
      if (!item) {
        throw new NotFoundError("Item not found");
      }

      const result = await loanRepository.createIfAvailable({
        ownerId,
        itemId,
        total: item.total,
      });

      if (result.status !== "created") {
        throw new ConflictError("Item is not available", "ITEM_UNAVAILABLE");
      }

      await audit.recordEvent({
        loanId: result.loan.id,
        actorId: ownerId,
        action: "loan.created",
      });

      return result.loan;
    },

    async listOwnLoans(ownerId) {
      await requireUser(ownerId);
      return loanRepository.findByOwner(ownerId);
    },

    async getLoan(loanId, actor) {
      const loan = await loanRepository.findById(loanId);
      if (!loan || (actor.role !== "admin" && loan.ownerId !== actor.id)) {
        throw new NotFoundError("Loan not found");
      }
      return loan;
    },

    async returnLoan(loanId, actor) {
      const loan = await loanRepository.findById(loanId);
      if (!loan || loan.ownerId !== actor.id) {
        throw new NotFoundError("Loan not found");
      }

      if (loan.status !== "active") {
        throw new ConflictError("Loan has already been returned", "ALREADY_RETURNED");
      }

      const updated = await loanRepository.markReturned(loanId);
      if (!updated) {
        throw new ConflictError("Loan has already been returned", "ALREADY_RETURNED");
      }

      await audit.recordEvent({
        loanId: updated.id,
        actorId: actor.id,
        action: "loan.returned",
      });

      return updated;
    },
  };
}
