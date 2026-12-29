import pg from "pg";
import { connectionOptions } from "./address.mjs";
import type { Database } from "./index";
import { BIGINT, DATE, tag } from "./tag";

/** Any PostgreSQL: Netlify Database, Neon, Supabase or your own. */
export async function connect(address: string): Promise<Database> {
  pg.types.setTypeParser(DATE, (text) => text);
  pg.types.setTypeParser(BIGINT, Number);
  // Each serverless copy of the app opens few connections, and lets go of them soon.
  const pool = new pg.Pool({ ...connectionOptions(address), max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000 });
  pool.on("error", (error) => console.error("Database connection lost", error));
  return {
    sql: tag((text, values) => pool.query(text, values)),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await work(tag((text, values) => client.query(text, values)));
        await client.query("commit");
        client.release();
        return result;
      } catch (error) {
        const lost = await client.query("rollback").then(() => false, () => true);
        client.release(lost);
        throw error;
      }
    },
  };
}
