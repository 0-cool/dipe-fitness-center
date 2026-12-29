// @ts-check
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** Any fixed number: it only has to be the same in every copy of the app. */
const LOCK = 20261229;

/**
 * Applies the database changes in netlify/database/migrations that have not been
 * applied yet, in name order, all of them or none. Netlify Database does this by
 * itself on deploy; this is for every other PostgreSQL, and for the local one.
 *
 * @param {(sql: string) => Promise<{ rows: any[] }[]>} exec Runs one or more statements, always on the same connection.
 * @param {string} [directory]
 * @returns {Promise<string[]>} The names applied now.
 */
export async function migrate(exec, directory = path.join(process.cwd(), "netlify/database/migrations")) {
  const quote = (/** @type {string} */ text) => `'${text.replaceAll("'", "''")}'`;
  const names = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
  const now = [];
  await exec("begin");
  try {
    // Two deploys at once must not both apply the same change.
    await exec(`select pg_advisory_xact_lock(${LOCK})`);
    await exec("create table if not exists app_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())");
    const [applied] = await exec("select name, checksum from app_migrations");
    const done = new Map(applied.rows.map((row) => [row.name, row.checksum]));
    for (const name of names) {
      const sql = (await readFile(path.join(directory, name), "utf8")).replaceAll("\r\n", "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      if (done.has(name)) {
        if (done.get(name) !== checksum) throw new Error(`${name} changed after it was applied. Add a new file instead.`);
        continue;
      }
      await exec(sql);
      await exec(`insert into app_migrations (name, checksum) values (${quote(name)}, ${quote(checksum)})`);
      now.push(name);
    }
    await exec("commit");
  } catch (error) {
    await exec("rollback").catch(() => {});
    throw error;
  }
  return now;
}
