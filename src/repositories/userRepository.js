import { pool } from "../db/postgres.js";

export async function findById(id) {
  const result = await pool.query(
    `SELECT id, display_name AS "displayName", role
     FROM vypujcky.users
     WHERE id = $1`,
    [id],
  );

  return result.rows[0] ?? null;
}

export async function findByUsername(username) {
  const result = await pool.query(
    `SELECT id, display_name AS "displayName", role, password_hash AS "passwordHash"
     FROM vypujcky.users
     WHERE username = $1`,
    [username],
  );

  return result.rows[0] ?? null;
}