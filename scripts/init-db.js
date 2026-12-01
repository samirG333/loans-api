import { pool } from "../src/db/postgres.js";
import { mongoClient, mongoDb } from "../src/db/mongo.js";
import { itemSchema } from "../src/schemas.js";
import { hashPassword } from "../src/auth/password.js";

const DEMO_PASSWORD = "demo-pass";

const users = [
  { id: 1, displayName: "Alice", role: "editor", username: "alice" },
  { id: 2, displayName: "Bob", role: "editor", username: "bob" },
  { id: 3, displayName: "Viewer", role: "viewer", username: "viewer" },
  { id: 4, displayName: "Admin", role: "admin", username: "admin" },
];

const items = [
  { id: 1, name: "Projektor", total: 2 },
  { id: 2, name: "Kamera", total: 1 },
];

try {
  for (const item of items) {
    itemSchema.parse(item);
  }

  await pool.query("DROP SCHEMA IF EXISTS vypujcky CASCADE");
  await pool.query("CREATE SCHEMA vypujcky");

  await pool.query(`
  CREATE TABLE vypujcky.users (
    id            INTEGER PRIMARY KEY,
    display_name  TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
    role          TEXT NOT NULL CHECK (role IN ('editor', 'viewer', 'admin')),
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  )
`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS vypujcky.items (
      id INTEGER PRIMARY KEY,
      name VARCHAR(120) NOT NULL CHECK (length(trim(name)) > 0),
      total INTEGER NOT NULL CHECK (total > 0)
    )
  `);

  for (const user of users) {
    const passwordHash = await hashPassword(DEMO_PASSWORD);

    await pool.query(
      `INSERT INTO vypujcky.users (id, display_name, role, username, password_hash)
     VALUES ($1, $2, $3, $4, $5)`,
      [user.id, user.displayName, user.role, user.username, passwordHash],
    );
  }
  
  for (const item of items) {
    await pool.query(
      `INSERT INTO vypujcky.items (id, name, total)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE
       SET name = EXCLUDED.name,
           total = EXCLUDED.total`,
      [item.id, item.name, item.total],
    );
  }

  await mongoClient.connect();

  const loans = mongoDb.collection("loans");

  await loans.createIndex({ userId: 1, createdAt: -1 });

  await loans.deleteMany({});

  console.log("Databáze jsou připravené a seed data obnovená.");
} catch (error) {
  console.error("Inicializace databází selhala:", error);
  process.exitCode = 1;
} finally {
  await Promise.all([pool.end(), mongoClient.close()]);
}
