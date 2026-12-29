/** Opens the database the other tools work on: DATABASE_URL, or the one in .data on this computer. */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { connectionOptions } from "../src/server/db/address.mjs";
import { migrate } from "../src/server/db/migrations.mjs";

/** @typedef {(sql: string, values?: unknown[]) => Promise<{ rows: any[] }>} Query */

/** @returns {Promise<{ query: Query, exec: Parameters<typeof migrate>[0], close: () => Promise<void> }>} */
export async function openLocalDatabase() {
  const folder = path.join(process.cwd(), ".data", "dipe");
  await mkdir(folder, { recursive: true });
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(folder);
  const exec = (/** @type {string} */ sql) => db.exec(sql);
  await migrate(exec);
  return { query: (sql, values) => db.query(sql, values), exec, close: () => db.close() };
}

/** @param {string} url */
export async function openDatabase(url) {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ ...connectionOptions(url), connectionTimeoutMillis: 20_000 });
  await client.connect();
  return {
    /** @type {Query} */
    query: (sql, values) => client.query(sql, values),
    exec: async (/** @type {string} */ sql) => [await client.query(sql)].flat(),
    close: () => client.end(),
  };
}
