import "server-only";
import path from "node:path";

/** sql`select * from members where id = ${id}`: values always travel as parameters, never as text. */
export type Sql = <T extends object>(strings: TemplateStringsArray, ...values: unknown[]) => Promise<T[]>;

export type Database = {
  sql: Sql;
  /** Runs everything or nothing. Use the sql it hands you, not the outer one. */
  transaction<T>(work: (sql: Sql) => Promise<T>): Promise<T>;
};

/** The site is up but nobody has connected a database yet. */
export class NoDatabase extends Error {
  constructor() {
    super("No database is connected");
  }
}

const shared = globalThis as { dipeDatabase?: Promise<Database> };

export function database(): Promise<Database> {
  return (shared.dipeDatabase ??= open().catch((error) => {
    shared.dipeDatabase = undefined;
    throw error;
  }));
}

async function open(): Promise<Database> {
  const url = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
  if (url) return (await import("./connected")).connect(url);
  // Kept inside this condition so the local database never travels with the real site.
  if (process.env.NODE_ENV !== "production") return (await import("./local")).openLocal(path.join(process.cwd(), ".data", "dipe"));
  throw new NoDatabase();
}
