import { addMonths, type Day } from "@/lib/dates";
import type { Sql } from "../db";
import type { Staff } from "./rule";

export const METHODS = { cash: "Efectivo", transfer: "Transferencia", card: "Tarjeta" } as const;
export type Method = keyof typeof METHODS;

/** Money not tied to a plan: left in advance, or paying what was owed. */
const ON_ACCOUNT = "Dinero para su cuenta";
/** Everything sold at the counter, taken together. */
export const ARTICLES = "Artículos";

type NewPayment = {
  requestId: string;
  memberId: number;
  /** The sale it came with, or null when it goes straight to the client's account. */
  membershipId: number | null;
  amountCents: number;
  method: Method;
  reference: string | null;
};

/** Returns the number of the payment, which is also the number of its receipt. */
export async function insertPayment(sql: Sql, staff: Staff, p: NewPayment, day: Day): Promise<number> {
  const [{ id }] = await sql<{ id: number }>`
    insert into payments (request_id, member_id, membership_id, amount_cents, method, reference, day, received_by)
    values (${p.requestId}, ${p.memberId}, ${p.membershipId}, ${p.amountCents}, ${p.method}, ${p.reference}, ${day}, ${staff.id})
    returning id`;
  return id;
}

/** Money received: a client's payment, whose number is its receipt, or something sold at the counter to anyone. */
export type Payment = {
  kind: "payment" | "sale";
  id: number;
  memberId: number | null;
  member: string | null;
  /** What it was for. */
  concept: string;
  amountCents: number;
  method: Method;
  reference: string | null;
  day: Day;
  paidAt: Date;
  receivedBy: string;
  voided: { by: string; reason: string } | null;
};

type Raw = {
  kind: Payment["kind"]; id: number; member_id: number | null; member: string | null; concept: string; amount_cents: number; method: Method; reference: string | null;
  day: Day; at: Date; received_by: string; voided_by: string | null; void_reason: string | null;
};

const toPayment = (p: Raw): Payment => ({
  kind: p.kind,
  id: p.id,
  memberId: p.member_id,
  member: p.member,
  concept: p.concept,
  amountCents: p.amount_cents,
  method: p.method,
  reference: p.reference,
  day: p.day,
  paidAt: p.at,
  receivedBy: p.received_by,
  voided: p.void_reason === null ? null : { by: p.voided_by ?? "", reason: p.void_reason },
});

/** Money received on some days, latest first. */
export const paymentsBetween = async (sql: Sql, from: Day, to: Day) =>
  (
    await sql<Raw>`
      select t.kind, t.id, t.member_id, m.name as member, coalesce(t.concept, ${ON_ACCOUNT}) as concept, t.amount_cents, t.method, t.reference, t.day, t.at,
        r.name as received_by, v.name as voided_by, t.void_reason
      from takings t left join members m on m.id = t.member_id join staff r on r.id = t.received_by left join staff v on v.id = t.voided_by
      where t.day between ${from}::date and ${to}::date order by t.at desc, t.id desc`
  ).map(toPayment);

/** Adds up what counts, by way of paying. Voided payments do not. */
export function totals(payments: Payment[]): Record<Method | "all", number> {
  const sum = { cash: 0, transfer: 0, card: 0, all: 0 };
  for (const p of payments)
    if (!p.voided) {
      sum[p.method] += p.amountCents;
      sum.all += p.amountCents;
    }
  return sum;
}

/** Splits what was received day by day, latest first. */
export function daysOf(payments: Payment[]): { day: Day; count: number; cents: number }[] {
  const found = new Map<Day, { day: Day; count: number; cents: number }>();
  for (const { day, voided, amountCents } of payments) {
    if (voided) continue;
    const sum = found.get(day) ?? { day, count: 0, cents: 0 };
    found.set(day, { day, count: sum.count + 1, cents: sum.cents + amountCents });
  }
  return [...found.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}

export type Part = { name: string; count: number; cents: number };

/** Splits what was received by concept, or by who received it, biggest first. What the counter sold is one concept. */
export function parts(payments: Payment[], by: "concept" | "receivedBy"): Part[] {
  const found = new Map<string, Part>();
  for (const p of payments) {
    if (p.voided) continue;
    const name = by === "concept" && p.kind === "sale" ? ARTICLES : p[by];
    const part = found.get(name) ?? { name, count: 0, cents: 0 };
    found.set(name, { ...part, count: part.count + 1, cents: part.cents + p.amountCents });
  }
  return [...found.values()].sort((a, b) => b.cents - a.cents);
}

export type MonthTotal = { month: Day; cents: number };

/** Money taken in each of the last months, oldest first, with empty months at zero. */
export async function monthlyTotals(sql: Sql, today: Day, months = 6): Promise<MonthTotal[]> {
  const first = addMonths(`${today.slice(0, 7)}-01`, 1 - months);
  const rows = await sql<{ month: string; cents: number }>`
    select to_char(day, 'YYYY-MM') as month, sum(amount_cents) as cents from takings
    where voided_at is null and day >= ${first} group by 1`;
  const byMonth = new Map(rows.map((r) => [r.month, r.cents]));
  return Array.from({ length: months }, (_, i) => {
    const month = addMonths(first, i);
    return { month, cents: byMonth.get(month.slice(0, 7)) ?? 0 };
  });
}
