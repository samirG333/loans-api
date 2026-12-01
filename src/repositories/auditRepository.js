import { mongoDb } from "../db/mongo.js";

const auditEvents = mongoDb.collection("audit_events");

function toAuditEvent(document) {
  return {
    id: document._id.toString(),
    loanId: document.loanId,
    actorId: document.actorId,
    action: document.action,
    at: document.at,
  };
}

export async function append({ loanId, actorId, action }) {
  const document = { loanId, actorId, action, at: new Date() };

  const result = await auditEvents.insertOne(document);

  return toAuditEvent({ ...document, _id: result.insertedId });
}

export async function findByLoanId(loanId) {
  const documents = await auditEvents.find({ loanId }).sort({ at: 1 }).toArray();

  return documents.map(toAuditEvent);
}