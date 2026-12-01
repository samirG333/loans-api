import { NotFoundError } from "../errors.js";

export function createAuditService({ auditRepository, loanRepository, logger = console }) {
  return {
    async recordEvent({ loanId, actorId, action }) {
      if (!auditRepository) {
        return null;
      }
      try {
        return await auditRepository.append({ loanId, actorId, action });
      } catch (error) {
        logger.error("Failed to record audit event:", error);
        return null;
      }
    },

    async listLoanAudit(loanId, actor) {
      const loan = await loanRepository.findById(loanId);
      if (!loan || (actor.role !== "admin" && loan.ownerId !== actor.id)) {
        throw new NotFoundError("Loan not found");
      }
      return auditRepository.findByLoanId(loanId);
    },
  };
}
