import { mongoClient, mongoDb } from "../src/db/mongo.js";
import * as loanRepository from "../src/repositories/loanRepository.js";

const TEST_ITEM_ID = 900001;
const ATTEMPTS = 20;
const SCENARIOS = [1, 3]; 

const loans = mongoDb.collection("loans");

async function runScenario(total) {
  await loans.deleteMany({ itemId: TEST_ITEM_ID });

  const results = await Promise.all(
    Array.from({ length: ATTEMPTS }, (_, index) =>
      loanRepository.createIfAvailable({ ownerId: index + 1, itemId: TEST_ITEM_ID, total }),
    ),
  );

  const created = results.filter((result) => result.status === "created").length;
  const unavailable = results.filter((result) => result.status === "unavailable").length;
  const active = await loanRepository.countActiveByItemId(TEST_ITEM_ID);

  await loans.deleteMany({ itemId: TEST_ITEM_ID });

  return { total, attempts: ATTEMPTS, created, unavailable, active, ok: created === total && active === total };
}

try {
  const rows = [];
  for (const total of SCENARIOS) {
    rows.push(await runScenario(total));
  }

  console.table(rows);

  if (rows.every((row) => row.ok)) {
    console.log("OK: never more active loans than total.");
  } else {
    console.error("FAIL: more loans were created than the item has pieces.");
    process.exitCode = 1;
  }
} finally {
  await mongoClient.close();
}