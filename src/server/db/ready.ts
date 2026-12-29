import "server-only";
import { database, NoDatabase, type Database } from "./index";

export type Trouble = "missing" | "empty" | "unreachable";

/**
 * Whether there is a database to work with, for the screens someone sees while
 * setting the site up. Everything past the sign-in page takes it for granted.
 */
export async function ready(): Promise<{ db: Database; started: boolean } | { trouble: Trouble }> {
  try {
    const db = await database();
    return { db, started: (await db.sql`select 1 from staff limit 1`).length > 0 };
  } catch (error) {
    if (error instanceof NoDatabase) return { trouble: "missing" };
    if ((error as { code?: string }).code === "42P01") return { trouble: "empty" }; // The table does not exist yet.
    console.error("The database does not answer", error);
    return { trouble: "unreachable" };
  }
}
