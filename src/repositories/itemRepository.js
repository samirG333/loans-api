import { pool } from "../db/postgres.js";

export async function findAll() {
  const result = await pool.query(
    `SELECT id, name, total
     FROM vypujcky.items
     ORDER BY id`,
  );

  return result.rows;
}

export async function findById(id) {
  const result = await pool.query(
    `SELECT id, name, total
     FROM vypujcky.items
     WHERE id = $1`,
    [id],
  );

  return result.rows[0] ?? null;
}