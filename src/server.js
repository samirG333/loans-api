import { createApp } from "./app.js";
import { config } from "./config.js";
import { mongoClient, mongoDb } from "./db/mongo.js";
import { pool } from "./db/postgres.js";
import * as auditRepository from "./repositories/auditRepository.js";
import * as itemRepository from "./repositories/itemRepository.js";
import * as loanRepository from "./repositories/loanRepository.js";
import * as userRepository from "./repositories/userRepository.js";

if (!config.jwtSecret) {
  throw new Error("JWT_SECRET environment variable is required");
}

const app = createApp({
  userRepository,
  itemRepository,
  loanRepository,
  auditRepository,
  jwtSecret: config.jwtSecret,
  jwtExpiresInSeconds: config.jwtExpiresInSeconds,
  healthChecks: {
    postgres: () => pool.query("SELECT 1"),
    mongo: () => mongoDb.command({ ping: 1 }),
  },
});

const server = app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});

async function shutdown() {
  server.close();
  await Promise.all([pool.end(), mongoClient.close()]);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
