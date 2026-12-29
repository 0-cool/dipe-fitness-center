import { randomUUID } from "node:crypto";
import type { Day } from "@/lib/dates";
import type { Database } from "@/server/db";
import { connect } from "@/server/db/connected";
import { openLocal } from "@/server/db/local";
import { addMember, type MemberInput } from "@/server/gym/members";
import { sell, type Sale } from "@/server/gym/memberships";
import { savePlan } from "@/server/gym/plans";
import type { Role, Staff } from "@/server/gym/rule";

export const TODAY: Day = "2026-12-29";

/** Set it to run the same tests on a PostgreSQL server: they empty that database, so give them one of their own. */
const server = process.env.TEST_DATABASE_URL;
let shared: Promise<Database> | undefined;

/** A real database, in memory unless told otherwise, with nothing in it. */
export async function emptyDatabase(): Promise<Database> {
  const db = await (shared ??= server ? connect(server) : openLocal());
  await db.sql`
    truncate staff, sessions, login_attempts, plans, members, memberships, payments, check_ins, messages, settings, activity restart identity cascade`;
  return db;
}

/** A gym: an owner, someone at the desk and the usual plans. */
export async function openGym() {
  const db = await emptyDatabase();
  const owner = await hire(db, "Dueño", "owner");
  const desk = await hire(db, "Recepción", "desk");
  await savePlan(db, owner, null, { name: "Mensual", priceCents: 150_000, unit: "month", count: 1 });
  await savePlan(db, owner, null, { name: "Quincenal", priceCents: 90_000, unit: "day", count: 15 });
  await savePlan(db, owner, null, { name: "Pase de un día", priceCents: 20_000, unit: "day", count: 1 });
  const plans = Object.fromEntries((await db.sql<{ id: number; name: string }>`select id, name from plans`).map((p) => [p.name, p.id]));
  return { db, owner, desk, plans };
}

export async function hire(db: Database, name: string, role: Role): Promise<Staff> {
  const username = name.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase();
  const [{ id }] = await db.sql<{ id: number }>`
    insert into staff (name, username, password_hash, role) values (${name}, ${username}, 'x', ${role}) returning id`;
  return { id, name, username, role };
}

export const enroll = (db: Database, staff: Staff, name: string, more: Partial<MemberInput> = {}) =>
  addMember(db, staff, { name, phone: null, whatsappOk: false, birthday: null, emergencyContact: null, notes: null, ...more });

export const sale = (memberId: number, planId: number, more: Partial<Sale> = {}): Sale => ({
  requestId: randomUUID(),
  memberId,
  planId,
  startsOn: null,
  priceCents: null,
  payment: null,
  ...more,
});

/** Sells a plan on a given day and says when it ends. */
export const sellOn = async (db: Database, staff: Staff, day: Day, ...args: Parameters<typeof sale>) =>
  (await sell(db, staff, sale(...args), day)).endsOn;
