import { mongoDb } from "../db/mongo.js";
import { ObjectId } from "mongodb";

const loans = mongoDb.collection("loans");

function toLoan(document) {
  return {
    id: document._id.toString(),
    itemId: document.itemId,
    ownerId: document.ownerId,
    status: document.status,
    createdAt: document.createdAt,
  };
}

const DUPLICATE_KEY = 11000;

export async function createIfAvailable({ ownerId, itemId, total }) {
  for (let slot = 1; slot <= total; slot++) {
    const document = {
      itemId,
      ownerId,
      slot,
      status: "active",
      createdAt: new Date(),
    };

    try {
      const result = await loans.insertOne(document);
      return {
        status: "created",
        loan: toLoan({ ...document, _id: result.insertedId }),
      };
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) throw error;
    }
  }

  return { status: "unavailable" };
}

function toObjectId(id) {
  return typeof id === "string" && /^[0-9a-f]{24}$/i.test(id)
    ? new ObjectId(id)
    : null;
}

export async function findById(id) {
  const objectId = toObjectId(id);
  if (!objectId) return null;

  const document = await loans.findOne({ _id: objectId });
  return document ? toLoan(document) : null;
}

export async function markReturned(id) {
  const objectId = toObjectId(id);
  if (!objectId) return null;

  const document = await loans.findOneAndUpdate(
    { _id: objectId, status: "active" },
    { $set: { status: "returned" } },
    { returnDocument: "after" },
  );
  return document ? toLoan(document) : null;
}

export async function findByOwner(ownerId) {
  const documents = await loans
    .find({ ownerId })
    .sort({ createdAt: -1 })
    .toArray();
  return documents.map(toLoan);
}

export async function findByItemId(itemId) {
  const documents = await loans
    .find({ itemId })
    .sort({ createdAt: -1 })
    .toArray();
  return documents.map(toLoan);
}

export async function countActiveByItemId(itemId) {
  return loans.countDocuments({ itemId, status: "active" });
}

export async function countActiveGroupedByItem() {
  const counts = await loans
    .aggregate([
      { $match: { status: "active" } },
      { $group: { _id: "$itemId", count: { $sum: 1 } } },
    ])
    .toArray();

  return new Map(counts.map((group) => [group._id, group.count]));
}

export async function countByItemId(itemId) {
  return loans.countDocuments({ itemId });
}

export async function create({ userId, itemId, createdAt }) {
  const loan = { userId, itemId, createdAt };

  const result = await loans.insertOne(loan);

  return {
    id: result.insertedId.toString(),
    userId,
    itemId,
    createdAt,
  };
}

export async function findByUserId(userId) {
  const documents = await loans
    .find({ userId })
    .sort({ createdAt: -1 })
    .toArray();

  return documents.map((document) => ({
    id: document._id.toString(),
    userId: document.userId,
    itemId: document.itemId,
    createdAt: document.createdAt,
  }));
}

export async function countGroupedByItem() {
  const counts = await loans
    .aggregate([
      {
        $group: {
          _id: "$itemId",
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();

  return new Map(counts.map((group) => [group._id, group.count]));
}
