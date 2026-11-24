import pg from "pg";
import { config } from "../config.js";

export const pool = new pg.Pool({
  connectionString: config.pgUrl,
  options: "-c search_path=vypujcky",
});