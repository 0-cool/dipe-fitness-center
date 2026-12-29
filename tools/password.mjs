/**
 * Gives someone a new password when nobody else can, for example the owner:
 *
 *   npm run admin:password -- usuario
 *
 * It works on the database in DATABASE_URL, or on the local one if that is not
 * set, and signs that person out everywhere.
 */
import { randomBytes } from "node:crypto";
import { hashPassword } from "../src/server/auth/hash.mjs";
import { openDatabase, openLocalDatabase } from "./database.mjs";

const username = process.argv[2]?.trim().toLowerCase();
if (!username) {
  console.error("Falta el usuario: npm run admin:password -- usuario");
  process.exit(1);
}

const url = process.env.DATABASE_URL;
const db = url ? await openDatabase(url) : await openLocalDatabase();
try {
  const password = randomBytes(12).toString("base64url");
  const { rows } = await db.query("update staff set password_hash = $1, active = true where username = $2 returning id", [await hashPassword(password), username]);
  if (rows.length) {
    await db.query("delete from sessions where staff_id = $1", [rows[0].id]);
    console.log(`\nContraseña nueva de ${username}: ${password}\nCámbiala al entrar, en Mi cuenta.\n`);
  } else {
    const all = await db.query("select username from staff order by username");
    console.error(all.rows.length ? `No existe ese usuario. Hay: ${all.rows.map((r) => r.username).join(", ")}` : "Todavía no hay ninguna cuenta. Créala en /admin.");
    process.exitCode = 1;
  }
} finally {
  await db.close();
}
