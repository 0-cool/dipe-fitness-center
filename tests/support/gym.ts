import { randomUUID } from "node:crypto";
import type { Day } from "@/lib/dates";
import type { Database } from "@/server/db";
import { connect } from "@/server/db/connected";
import { openLocal } from "@/server/db/local";
import { addMember, type MemberInput } from "@/server/gym/members";
import { sell, type Sale } from "@/server/gym/memberships";
import { savePlan } from "@/server/gym/plans";
import type { Role, Staff } from "@/server/gym/rule";
import { sellItems, type Line, type Ticket } from "@/server/gym/sales";

export const TODAY: Day = "2026-12-29";

/** Set it to run the same tests on a PostgreSQL server: they empty that database, so give them one of their own. */
const server = process.env.TEST_DATABASE_URL;
let shared: Promise<Database> | undefined;

/** A real database, in memory unless told otherwise, with nothing in it. */
export async function emptyDatabase(): Promise<Database> {
  const db = await (shared ??= server ? connect(server) : openLocal());
  await db.sql`
    truncate staff, sessions, login_attempts, plans, imports, members, memberships, payments, adjustments, check_ins, messages, settings, activity, products, sales, sale_items
    restart identity cascade`;
  return db;
}

/** A gym: an owner, someone at the desk, the prices DIPE has and one plan counted in days. */
export async function openGym() {
  const db = await emptyDatabase();
  const owner = await hire(db, "Dueño", "owner");
  const desk = await hire(db, "Recepción", "desk");
  await savePlan(db, owner, null, { name: "Inscripción", priceCents: 110_000, unit: "month", count: 1, joining: true });
  await savePlan(db, owner, null, { name: "Mensualidad", priceCents: 95_000, unit: "month", count: 1, joining: false });
  await savePlan(db, owner, null, { name: "Quincenal", priceCents: 60_000, unit: "day", count: 15, joining: false });
  await savePlan(db, owner, null, { name: "Pase por día", priceCents: 10_000, unit: "day", count: 1, joining: false });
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
  addMember(db, staff, { name, phone: null, whatsappOk: false, shift: null, birthday: null, emergencyContact: null, notes: null, ...more });

export const sale = (memberId: number, planId: number, more: Partial<Sale> = {}): Sale => ({
  requestId: randomUUID(),
  memberId,
  planId,
  startsOn: null,
  priceCents: null,
  payment: null,
  ...more,
});

/** Something written down at the counter, with its price. */
export const written = (name: string, priceCents: number, quantity = 1): Line => ({ name, priceCents, quantity });

export const ticket = (lines: Line[], to: Ticket["to"] = "cash"): Ticket => ({ requestId: randomUUID(), lines, to });

/** Something a client takes on their account, and what is left in it. */
export const takeOnAccount = async (db: Database, staff: Staff, memberId: number, name: string, cents: number, day = TODAY) =>
  (await sellItems(db, staff, ticket([written(name, cents)], { memberId }), day)).member!.balance;

/** What someone hands over in cash: an amount, or exactly what is missing. */
export const cash = (amountCents: number | "exact") => ({ amountCents, method: "cash" as const, reference: null });

/** Sells a plan on a given day and says when it ends. */
export const sellOn = async (db: Database, staff: Staff, day: Day, ...args: Parameters<typeof sale>) =>
  (await sell(db, staff, sale(...args), day)).endsOn;
