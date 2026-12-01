import { pool } from "../db/postgres.js";

const COLUMNS = "id, name, description, total";

const UPDATABLE_COLUMNS = {
  name: "name",
  description: "description",
  total: "total",
};

export async function findAll() {
  const result = await pool.query(`SELECT ${COLUMNS} FROM vypujcky.items ORDER BY id`);

  return result.rows;
}

export async function findById(id) {
  const result = await pool.query(`SELECT ${COLUMNS} FROM vypujcky.items WHERE id = $1`, [id]);

  return result.rows[0] ?? null;
}

export async function create({ name, description = "", total }) {
  const result = await pool.query(
    `INSERT INTO vypujcky.items (name, description, total)
     VALUES ($1, $2, $3)
     RETURNING ${COLUMNS}`,
    [name, description, total],
  );

  return result.rows[0];
}

export async function update(id, patch) {
  const entries = Object.entries(patch).filter(([key]) => Object.hasOwn(UPDATABLE_COLUMNS, key));
  if (entries.length === 0) return findById(id);

  const assignments = entries.map(([key], index) => `${UPDATABLE_COLUMNS[key]} = $${index + 2}`);
  const values = entries.map(([, value]) => value);

  const result = await pool.query(
    `UPDATE vypujcky.items
     SET ${assignments.join(", ")}
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [id, ...values],
  );

  return result.rows[0] ?? null;
}