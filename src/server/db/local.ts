import { mkdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type { Database } from "./index";
import { migrate } from "./migrations.mjs";
import { BIGINT, DATE, tag } from "./tag";

/** A real PostgreSQL inside Node, kept in a folder or in memory. For development and tests: nothing to install. */
export async function openLocal(folder?: string): Promise<Database> {
  if (folder) await mkdir(folder, { recursive: true });
  const db = new PGlite({ dataDir: folder, parsers: { [DATE]: (text: string) => text, [BIGINT]: Number } });
  await db.waitReady;
  await migrate((sql) => db.exec(sql));
  return {
    sql: tag((text, values) => db.query(text, values)),
    transaction: (work) => db.transaction((tx) => work(tag((text, values) => tx.query(text, values)))),
  };
}
