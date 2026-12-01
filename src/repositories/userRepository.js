import { pool } from "../db/postgres.js";

export async function findById(id) {
  const result = await pool.query(
    `SELECT id, display_name AS "displayName"
     FROM vypujcky.users
     WHERE id = $1`,
    [id],
  );

  return result.rows[0] ?? null;
}