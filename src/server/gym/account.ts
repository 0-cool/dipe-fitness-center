import type { Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import type { Database, Sql } from "../db";
import { record } from "./log";
import { insertPayment, type Method } from "./payments";
import { Rule, ownerOnly, type Staff } from "./rule";

/**
 * Each client has one account. Payments add to it, plans and anything taken from
 * the fridge subtract. What is left over is their fund; below zero, their debt.
 */
export async function balanceOf(sql: Sql, memberId: number): Promise<number> {
  const [{ balance }] = await sql<{ balance: number }>`
    select coalesce((select sum(amount_cents) from payments where member_id = ${memberId} and voided_at is null), 0)
      + coalesce((select sum(amount_cents) from adjustments where member_id = ${memberId} and voided_at is null), 0)
      - coalesce((select sum(price_cents) from memberships where member_id = ${memberId} and cancelled_at is null), 0) as balance`;
  return balance;
}

/** Makes everything that touches one client's account take turns. */
export async function holdMember(sql: Sql, id: number): Promise<void> {
  const [member] = await sql<{ archived: boolean }>`select archived_at is not null as archived from members where id = ${id} for update`;
  if (!member) throw new Rule("Ese cliente no existe.");
  if (member.archived) throw new Rule("Este cliente está archivado. El dueño puede recuperarlo desde sus datos.");
}

export type Received = { requestId: string; memberId: number; amountCents: number; method: Method; reference: string | null };

/** Money for the account: to pay a debt, or to leave in advance. */
export async function receive(db: Database, staff: Staff, money: Received, today: Day): Promise<{ paymentId: number; balance: number }> {
  return db.transaction(async (sql) => {
    await holdMember(sql, money.memberId);
    const [already] = await sql<{ id: number }>`select id from payments where request_id = ${money.requestId}`;
    const paymentId = already?.id ?? (await insertPayment(sql, staff, { ...money, membershipId: null }, today));
    return { paymentId, balance: await balanceOf(sql, money.memberId) };
  });
}

export type Taken = { requestId: string; memberId: number; concept: string; amountCents: number };

/** Something taken on account, like a bottle of water. */
export async function take(db: Database, staff: Staff, { requestId, memberId, amountCents, ...taken }: Taken, today: Day): Promise<number> {
  const concept = taken.concept.trim().replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
  if (concept.length < 2) throw new Rule("Escribe qué se llevó.", "concept");
  return db.transaction(async (sql) => {
    await holdMember(sql, memberId);
    await sql`
      insert into adjustments (request_id, member_id, concept, amount_cents, day, by_staff)
      values (${requestId}, ${memberId}, ${concept}, ${-amountCents}, ${today}, ${staff.id}) on conflict (request_id) do nothing`;
    return balanceOf(sql, memberId);
  });
}

/** What people usually take, with its last price, so the desk types it once. */
export const usualConcepts = (sql: Sql) =>
  sql<{ concept: string; cents: number }>`
    select concept, cents from (
      select distinct on (lower(concept)) concept, -amount_cents as cents, id from adjustments
      where amount_cents < 0 and not imported and voided_at is null order by lower(concept), id desc
    ) latest order by id desc limit 12`;

type Kind = "sale" | "payment" | "adjustment";
export type Movement = {
  /** What to undo: the sale if there was one, or else the money or the item on its own. */
  kind: Kind;
  id: number;
  day: Day;
  at: Date;
  concept: string;
  /** What it cost, or 0 when money simply came in. */
  chargedCents: number;
  /** What was paid at that moment. */
  paid: { receipt: number; amountCents: number; method: Method; reference: string | null; voided: boolean } | null;
  /** The account right after. */
  balance: number;
  by: string;
  imported: boolean;
  voided: { by: string; reason: string } | null;
};

type Raw = {
  kind: Kind; id: number; day: Day; at: Date; concept: string; charged: number; receipt: number | null; paid: number | null; method: Method | null; reference: string | null; returned: boolean;
  by: string; imported: boolean; voided_by: string | null; reason: string | null; counts: number;
};

/** Everything that has moved a client's account, latest first, with what was left after each. */
export async function movementsOf(sql: Sql, memberId: number): Promise<Movement[]> {
  const rows = await sql<Raw>`
    select 'sale' as kind, s.id, (s.created_at at time zone 'America/Santo_Domingo')::date as day, s.created_at as at, s.plan_name as concept, s.price_cents as charged,
      p.id as receipt, p.amount_cents as paid, p.method, p.reference, p.voided_at is not null as returned, r.name as by, s.imported, v.name as voided_by, s.cancel_reason as reason,
      case when s.cancelled_at is null then -s.price_cents else 0 end + case when p.id is not null and p.voided_at is null then p.amount_cents else 0 end as counts
    from memberships s left join payments p on p.membership_id = s.id and p.request_id = s.request_id
      join staff r on r.id = s.created_by left join staff v on v.id = s.cancelled_by
    where s.member_id = ${memberId}
    union all
    select 'payment', p.id, p.day, p.paid_at, 'Dinero recibido', 0, p.id, p.amount_cents, p.method, p.reference, p.voided_at is not null, r.name, false, v.name, p.void_reason,
      case when p.voided_at is null then p.amount_cents else 0 end
    from payments p join staff r on r.id = p.received_by left join staff v on v.id = p.voided_by left join memberships s on s.id = p.membership_id
    where p.member_id = ${memberId} and p.request_id is distinct from s.request_id
    union all
    select 'adjustment', a.id, a.day, a.at, a.concept, -a.amount_cents, null, null, null, null, false, r.name, a.imported, v.name, a.void_reason,
      case when a.voided_at is null then a.amount_cents else 0 end
    from adjustments a join staff r on r.id = a.by_staff left join staff v on v.id = a.voided_by
    where a.member_id = ${memberId}
    order by at, id`;
  let balance = 0;
  return rows
    .map((m): Movement => {
      balance += m.counts;
      return {
        kind: m.kind,
        id: m.id,
        day: m.day,
        at: m.at,
        concept: m.concept,
        chargedCents: m.charged,
        paid: m.receipt !== null && m.paid !== null && m.method ? { receipt: m.receipt, amountCents: m.paid, method: m.method, reference: m.reference, voided: m.returned } : null,
        balance,
        by: m.by,
        imported: m.imported,
        voided: m.reason === null ? null : { by: m.voided_by ?? "", reason: m.reason },
      };
    })
    .reverse();
}

export const reasonFrom = (text: string) => {
  const reason = text.trim();
  if (reason.length < 3) throw new Rule("Escribe el motivo.", "reason");
  return reason.slice(0, 200);
};

const NAMES: Record<Kind, string> = { sale: "Venta anulada", payment: "Pago anulado", adjustment: "Consumo anulado" };

/**
 * Undoes something done by mistake, leaving it on record. When money came with a
 * sale, `refund` says whether it was handed back or stays in the client's fund.
 */
export async function undo(sql: Sql, staff: Staff, { kind, id }: { kind: Kind; id: number }, refund: boolean, reason: string): Promise<void> {
  let undone: { member_id: number; what: string } | undefined;
  let returned = 0;
  if (kind === "sale") {
    [undone] = await sql<{ member_id: number; what: string }>`
      update memberships set cancelled_at = now(), cancelled_by = ${staff.id}, cancel_reason = ${reason}
      where id = ${id} and cancelled_at is null returning member_id, plan_name as what`;
    if (undone && refund) {
      const back = await sql<{ amount_cents: number }>`
        update payments set voided_at = now(), voided_by = ${staff.id}, void_reason = ${reason}
        where membership_id = ${id} and voided_at is null returning amount_cents`;
      returned = back.reduce((sum, p) => sum + p.amount_cents, 0);
    }
  } else if (kind === "payment") {
    const [payment] = await sql<{ member_id: number; amount_cents: number }>`
      update payments set voided_at = now(), voided_by = ${staff.id}, void_reason = ${reason}
      where id = ${id} and voided_at is null returning member_id, amount_cents`;
    undone = payment && { member_id: payment.member_id, what: `Recibo ${id}, ${pesos(payment.amount_cents)}` };
  } else {
    [undone] = await sql<{ member_id: number; what: string }>`
      update adjustments set voided_at = now(), voided_by = ${staff.id}, void_reason = ${reason}
      where id = ${id} and voided_at is null returning member_id, concept as what`;
  }
  if (!undone) throw new Rule("Eso ya estaba anulado.");
  await record(sql, staff, NAMES[kind], `${undone.what}${returned ? `, se devolvieron ${pesos(returned)}` : ""}. ${reason}`, undone.member_id);
}

export async function undoMovement(db: Database, staff: Staff, movement: { kind: Kind; id: number }, refund: boolean, why: string): Promise<void> {
  ownerOnly(staff);
  const reason = reasonFrom(why);
  await db.transaction((sql) => undo(sql, staff, movement, refund, reason));
}
