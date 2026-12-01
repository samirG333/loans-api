import { mongoDb } from "../db/mongo.js";

const loans = mongoDb.collection("loans");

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
