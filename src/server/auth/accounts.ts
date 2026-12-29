import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Database, Sql } from "../db";
import { record } from "../gym/log";
import { Rule, ownerOnly, type Role, type Staff } from "../gym/rule";
import { checkPassword, hashPassword, verifyPassword } from "./passwords";

/** Two weeks without use ends a session; two months ends it regardless. */
export const SESSION_DAYS = { idle: 14, most: 60 };

/** Wrong guesses allowed in fifteen minutes. */
const TRIES = { samePersonSamePlace: 5, samePlace: 30, samePerson: 50 };

const digest = (text: string) => createHash("sha256").update(text).digest("hex");

/** Counts a try, or refuses it when there have been too many. */
async function countTry(db: Database, username: string, ip: string): Promise<boolean> {
  return db.transaction(async (sql) => {
    // Tries for the same name take turns, so a burst of them cannot all slip under the limit.
    await sql`select pg_advisory_xact_lock(hashtext(${username}))`;
    const [tries] = await sql<{ both: number; place: number; person: number }>`
      select count(*) filter (where username = ${username} and ip = ${ip}) as both,
        count(*) filter (where ip = ${ip}) as place,
        count(*) filter (where username = ${username}) as person
      from login_attempts where at > now() - interval '15 minutes'`;
    if (tries.both >= TRIES.samePersonSamePlace || tries.place >= TRIES.samePlace || tries.person >= TRIES.samePerson) return false;
    await sql`insert into login_attempts (username, ip) values (${username}, ${ip})`;
    return true;
  });
}

const TOO_MANY = "Demasiados intentos. Espera 15 minutos y prueba otra vez.";

const cleanUsername = (text: string) => text.trim().toLowerCase();

/** Returns the key to keep in the browser. */
export async function signIn(db: Database, { username, password, ip }: { username: string; password: string; ip: string }): Promise<string> {
  const name = cleanUsername(username).slice(0, 60);
  if (!name || !password) throw new Rule("Escribe tu usuario y tu contraseña.", name ? "password" : "username");
  if (!(await countTry(db, name, ip))) throw new Rule(TOO_MANY);
  const [staff] = await db.sql<{ id: number; password_hash: string; active: boolean }>`
    select id, password_hash, active from staff where username = ${name}`;
  const right = await verifyPassword(password.slice(0, 200), staff?.password_hash);
  if (!staff || !right || !staff.active) throw new Rule("El usuario o la contraseña no son correctos.");
  await db.sql`delete from login_attempts where (username = ${name} and ip = ${ip}) or at < now() - interval '1 day'`;
  await db.sql`delete from sessions where expires_at < now()`;
  await db.sql`update staff set last_login_at = now() where id = ${staff.id}`;
  return openSession(db.sql, staff.id);
}

async function openSession(sql: Sql, staffId: number): Promise<string> {
  const key = randomBytes(32).toString("base64url");
  await sql`insert into sessions (key_hash, staff_id, expires_at) values (${digest(key)}, ${staffId}, now() + make_interval(days => ${SESSION_DAYS.idle}))`;
  return key;
}

/** Who a browser belongs to, if its session is still good. */
export async function staffFor(db: Database, key: string): Promise<Staff | null> {
  const hash = digest(key);
  const [found] = await db.sql<Staff & { stale: boolean }>`
    select s.id, s.name, s.username, s.role, x.expires_at < now() + make_interval(days => ${SESSION_DAYS.idle - 1}) as stale
    from sessions x join staff s on s.id = x.staff_id
    where x.key_hash = ${hash} and x.expires_at > now() and s.active`;
  if (!found) return null;
  const { stale, ...staff } = found;
  // Once a day at most, so reading a page does not always mean writing.
  if (stale)
    await db.sql`
      update sessions set expires_at = least(now() + make_interval(days => ${SESSION_DAYS.idle}), created_at + make_interval(days => ${SESSION_DAYS.most}))
      where key_hash = ${hash}`;
  return staff;
}

export const signOut = (db: Database, key: string) => db.sql`delete from sessions where key_hash = ${digest(key)}`;

const hasStaff = async (sql: Sql) => (await sql`select 1 from staff limit 1`).length > 0;

export type Account = { name: string; username: string; password: string };

function check({ name, username, password }: Account) {
  if (name.trim().length < 2) throw new Rule("Escribe el nombre.", "name");
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Rule("El usuario lleva de 3 a 30 letras o números, sin espacios ni acentos.", "username");
  checkPassword(password, username);
}

/** The first account. It asks for a code only whoever runs the site knows, so a stranger cannot get there first. */
export async function createFirstOwner(db: Database, account: Account, { code, expected, ip }: { code: string; expected: string | null; ip: string }): Promise<string> {
  if (expected !== null) {
    if (!expected) throw new Rule("Falta definir el código de instalación.");
    if (!(await countTry(db, "(instalar)", ip))) throw new Rule(TOO_MANY);
    if (!timingSafeEqual(Buffer.from(digest(code.trim())), Buffer.from(digest(expected)))) throw new Rule("Ese no es el código de instalación.", "code");
  }
  const username = cleanUsername(account.username);
  check({ ...account, username });
  const hash = await hashPassword(account.password);
  return db.transaction(async (sql) => {
    await sql`lock table staff in share row exclusive mode`;
    if (await hasStaff(sql)) throw new Rule("Ya existe la cuenta del dueño. Entra con ella.");
    const [{ id }] = await sql<{ id: number }>`
      insert into staff (name, username, password_hash, role, last_login_at) values (${account.name.trim()}, ${username}, ${hash}, 'owner', now()) returning id`;
    return openSession(sql, id);
  });
}

export type StaffRow = Staff & { active: boolean; lastLogin: Date | null };

export const listStaff = (sql: Sql) =>
  sql<StaffRow>`select id, name, username, role, active, last_login_at as "lastLogin" from staff order by active desc, role desc, lower(name)`;

export async function addStaff(db: Database, by: Staff, account: Account & { role: Role }): Promise<void> {
  ownerOnly(by);
  const username = cleanUsername(account.username);
  check({ ...account, username });
  const hash = await hashPassword(account.password);
  await db.transaction(async (sql) => {
    const added = await sql`
      insert into staff (name, username, password_hash, role) values (${account.name.trim()}, ${username}, ${hash}, ${account.role})
      on conflict (username) do nothing returning id`;
    if (!added.length) throw new Rule("Ese usuario ya existe. Elige otro.", "username");
    await record(sql, by, "Persona nueva en el equipo", `${account.name.trim()} (${username})`);
  });
}

/** A new password for someone who forgot theirs. It signs them out everywhere. */
export async function resetPassword(db: Database, by: Staff, id: number, password: string): Promise<void> {
  ownerOnly(by);
  const [staff] = await db.sql<{ name: string; username: string }>`select name, username from staff where id = ${id}`;
  if (!staff) throw new Rule("Esa cuenta no existe.");
  checkPassword(password, staff.username);
  const hash = await hashPassword(password);
  await db.transaction(async (sql) => {
    await sql`update staff set password_hash = ${hash} where id = ${id}`;
    await sql`delete from sessions where staff_id = ${id}`;
    await record(sql, by, "Contraseña cambiada", staff.name);
  });
}

/** Someone who leaves keeps their name in the books but can no longer get in. */
export async function setStaffActive(db: Database, by: Staff, id: number, active: boolean): Promise<void> {
  ownerOnly(by);
  if (id === by.id) throw new Rule("No puedes quitarte el acceso a ti mismo.");
  await db.transaction(async (sql) => {
    const [staff] = await sql<{ name: string }>`update staff set active = ${active} where id = ${id} returning name`;
    if (!staff) throw new Rule("Esa cuenta no existe.");
    if (!active) await sql`delete from sessions where staff_id = ${id}`;
    await record(sql, by, active ? "Acceso devuelto" : "Acceso quitado", staff.name);
  });
}

/** Changes your own password and leaves only this browser signed in. */
export async function changePassword(db: Database, staff: Staff, { current, next, key, ip }: { current: string; next: string; key: string; ip: string }): Promise<void> {
  if (!(await countTry(db, staff.username, ip))) throw new Rule(TOO_MANY);
  const [{ password_hash }] = await db.sql<{ password_hash: string }>`select password_hash from staff where id = ${staff.id}`;
  if (!(await verifyPassword(current, password_hash))) throw new Rule("Esa no es tu contraseña actual.", "current");
  checkPassword(next, staff.username, "next");
  const hash = await hashPassword(next);
  await db.transaction(async (sql) => {
    await sql`update staff set password_hash = ${hash} where id = ${staff.id}`;
    await sql`delete from sessions where staff_id = ${staff.id} and key_hash <> ${digest(key)}`;
    await sql`delete from login_attempts where username = ${staff.username} and ip = ${ip}`;
  });
}

export const signOutOthers = (db: Database, staff: Staff, key: string) =>
  db.sql`delete from sessions where staff_id = ${staff.id} and key_hash <> ${digest(key)}`;
