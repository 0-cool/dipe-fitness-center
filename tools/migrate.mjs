/**
 * Brings the database up to date. Runs before each deploy (see netlify.toml).
 *
 * With Netlify Database there is nothing to do: Netlify applies the files in
 * netlify/database/migrations itself. With any other PostgreSQL, set DATABASE_URL.
 */
import { migrate } from "../src/server/db/migrations.mjs";
import { openDatabase } from "./database.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.log(process.env.NETLIFY_DB_URL ? "Netlify Database applies its own changes." : "DATABASE_URL is not set: no database to update.");
  process.exit(0);
}

const db = await openDatabase(url);
try {
  const applied = await migrate(db.exec);
  console.log(applied.length ? `Applied: ${applied.join(", ")}` : "The database is up to date.");
} finally {
  await db.close();
}
