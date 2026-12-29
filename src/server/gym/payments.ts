import { addMonths, type Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import type { Database, Sql } from "../db";
import { record } from "./log";
import { Rule, ownerOnly, type Staff } from "./rule";

export const METHODS = { cash: "Efectivo", transfer: "Transferencia", card: "Tarjeta" } as const;
export type Method = keyof typeof METHODS;

type NewPayment = { requestId: string; memberId: number; membershipId: number; amountCents: number; method: Method; reference: string | null };

/** Returns the number of the payment, which is also the number of its receipt. */
export async function insertPayment(sql: Sql, staff: Staff, p: NewPayment, day: Day): Promise<number> {
  const [{ id }] = await sql<{ id: number }>`
    insert into payments (request_id, member_id, membership_id, amount_cents, method, reference, day, received_by)
    values (${p.requestId}, ${p.memberId}, ${p.membershipId}, ${p.amountCents}, ${p.method}, ${p.reference}, ${day}, ${staff.id})
    returning id`;
  return id;
}

export type Paid = { memberId: number; paymentId: number; owed: number };

/** A later payment towards a membership that was not paid in full. */
export async function pay(db: Database, staff: Staff, payment: Omit<NewPayment, "memberId">, today: Day): Promise<Paid> {
  return db.transaction(async (sql) => {
    const [sold] = await sql<{ member_id: number; price_cents: number; cancelled_at: Date | null }>`
      select member_id, price_cents, cancelled_at from memberships where id = ${payment.membershipId} for update`;
    if (!sold || sold.cancelled_at) throw new Rule("Esa membresía ya no está activa.");
    const memberId = sold.member_id;
    const [{ paid, repeated }] = await sql<{ paid: number; repeated: number | null }>`
      select coalesce(sum(amount_cents) filter (where voided_at is null), 0) as paid, max(id) filter (where request_id = ${payment.requestId}) as repeated
      from payments where membership_id = ${payment.membershipId}`;
    const owed = sold.price_cents - paid;
    if (repeated) return { memberId, paymentId: repeated, owed };
    if (owed <= 0) throw new Rule("Esta membresía ya está pagada.");
    if (payment.amountCents > owed) throw new Rule(`Solo debe ${pesos(owed)}.`, "amount");
    return { memberId, paymentId: await insertPayment(sql, staff, { ...payment, memberId }, today), owed: owed - payment.amountCents };
  });
}

export async function voidPayment(db: Database, staff: Staff, id: number, why: string): Promise<void> {
  ownerOnly(staff);
  const reason = why.trim().slice(0, 200);
  if (reason.length < 3) throw new Rule("Escribe el motivo.", "reason");
  await db.transaction(async (sql) => {
    const [voided] = await sql<{ member_id: number; amount_cents: number }>`
      update payments set voided_at = now(), voided_by = ${staff.id}, void_reason = ${reason}
      where id = ${id} and voided_at is null returning member_id, amount_cents`;
    if (!voided) throw new Rule("Ese pago ya estaba anulado.");
    await record(sql, staff, "Pago anulado", `Recibo ${id}, ${pesos(voided.amount_cents)}. ${reason}`, voided.member_id);
  });
}

export type Payment = {
  id: number;
  memberId: number;
  member: string;
  plan: string;
  amountCents: number;
  method: Method;
  reference: string | null;
  day: Day;
  paidAt: Date;
  receivedBy: string;
  voided: { by: string; reason: string } | null;
};

type Raw = {
  id: number; member_id: number; member: string; plan_name: string; amount_cents: number; method: Method; reference: string | null;
  day: Day; paid_at: Date; received_by: string; voided_by: string | null; void_reason: string | null;
};

const toPayment = (p: Raw): Payment => ({
  id: p.id,
  memberId: p.member_id,
  member: p.member,
  plan: p.plan_name,
  amountCents: p.amount_cents,
  method: p.method,
  reference: p.reference,
  day: p.day,
  paidAt: p.paid_at,
  receivedBy: p.received_by,
  voided: p.void_reason === null ? null : { by: p.voided_by ?? "", reason: p.void_reason },
});

/** Payments, latest first: those of a member, or those of some days. */
const listPayments = async (sql: Sql, { memberId = null, from = null, to = null }: { memberId?: number | null; from?: Day | null; to?: Day | null }) =>
  (
    await sql<Raw>`
      select p.id, p.member_id, m.name as member, s.plan_name, p.amount_cents, p.method, p.reference, p.day, p.paid_at,
        r.name as received_by, v.name as voided_by, p.void_reason
      from payments p join members m on m.id = p.member_id join memberships s on s.id = p.membership_id
        join staff r on r.id = p.received_by left join staff v on v.id = p.voided_by
      where (${memberId}::int is null or p.member_id = ${memberId}::int)
        and (${from}::date is null or p.day between ${from}::date and ${to}::date)
      order by p.id desc`
  ).map(toPayment);

export const paymentsOf = (sql: Sql, memberId: number) => listPayments(sql, { memberId });
export const paymentsBetween = (sql: Sql, from: Day, to: Day) => listPayments(sql, { from, to });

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

export type MonthTotal = { month: Day; cents: number };

/** Money taken in each of the last months, oldest first, with empty months at zero. */
export async function monthlyTotals(sql: Sql, today: Day, months = 6): Promise<MonthTotal[]> {
  const first = addMonths(`${today.slice(0, 7)}-01`, 1 - months);
  const rows = await sql<{ month: string; cents: number }>`
    select to_char(day, 'YYYY-MM') as month, sum(amount_cents) as cents from payments
    where voided_at is null and day >= ${first} group by 1`;
  const byMonth = new Map(rows.map((r) => [r.month, r.cents]));
  return Array.from({ length: months }, (_, i) => {
    const month = addMonths(first, i);
    return { month, cents: byMonth.get(month.slice(0, 7)) ?? 0 };
  });
}
