import { type Day, dayOfMonth, daysBetween, shortDay } from "@/lib/dates";
import { anchorAfter, anchorFor, lastDay, nextStart, renewsOn, type Length, type Run, type Unit } from "@/lib/membership";
import { pesos } from "@/lib/money";
import type { Database, Sql } from "../db";
import { record } from "./log";
import { insertPayment, type Method } from "./payments";
import { Rule, ownerOnly, type Staff } from "./rule";

export type Membership = {
  id: number;
  plan: string;
  priceCents: number;
  paidCents: number;
  startsOn: Day;
  endsOn: Day;
  cancelledAt: Date | null;
  cancelReason: string | null;
  /** Came with the list the gym kept before, already paid. */
  imported: boolean;
};

type Raw = { id: number; imported: boolean; plan_name: string; price_cents: number; paid: number; starts_on: Day; ends_on: Day; cancelled_at: Date | null; cancel_reason: string | null };

export const membershipsOf = async (sql: Sql, memberId: number): Promise<Membership[]> =>
  (
    await sql<Raw>`
      select s.id, s.plan_name, s.price_cents, s.starts_on, s.ends_on, s.cancelled_at, s.cancel_reason, s.imported,
        coalesce((select sum(p.amount_cents) from payments p where p.membership_id = s.id and p.voided_at is null), 0) as paid
      from memberships s where s.member_id = ${memberId} order by s.starts_on desc, s.id desc`
  ).map((s) => ({
    id: s.id,
    plan: s.plan_name,
    priceCents: s.price_cents,
    paidCents: s.paid,
    startsOn: s.starts_on,
    endsOn: s.ends_on,
    cancelledAt: s.cancelled_at,
    cancelReason: s.cancel_reason,
    imported: s.imported,
  }));

/** The last day already paid for or promised, which is where a renewal picks up. */
export async function runningUntil(sql: Sql, memberId: number): Promise<Run | null> {
  const [last] = await sql<Run>`
    select ends_on as "endsOn", unit, anchor_day as anchor from memberships
    where member_id = ${memberId} and cancelled_at is null order by ends_on desc, id desc limit 1`;
  return last ?? null;
}

export type Sale = {
  /** Made with the form, so sending it twice sells once. */
  requestId: string;
  memberId: number;
  planId: number;
  /** Empty means "right after what they already have". */
  startsOn: Day | null;
  /** Only the owner may change a plan's price. */
  priceCents: number | null;
  /** null when nothing is paid yet. */
  payment: { amountCents: number | "full"; method: Method; reference: string | null } | null;
};

export type Sold = { membershipId: number; paymentId: number | null; endsOn: Day };

export async function sell(db: Database, staff: Staff, sale: Sale, today: Day): Promise<Sold> {
  return db.transaction(async (sql) => {
    // Holding the member's row makes two simultaneous sales take turns.
    const [member] = await sql<{ archived_at: Date | null }>`select archived_at from members where id = ${sale.memberId} for update`;
    if (!member) throw new Rule("Ese cliente no existe.");
    if (member.archived_at) throw new Rule("Este cliente está archivado. Recupéralo antes de venderle un plan.");

    const [already] = await sql<{ id: number; ends_on: Day; payment: number | null }>`
      select s.id, s.ends_on, p.id as payment from memberships s left join payments p on p.request_id = s.request_id where s.request_id = ${sale.requestId}`;
    if (already) return { membershipId: already.id, paymentId: already.payment, endsOn: already.ends_on };

    const [plan] = await sql<Length & { id: number; name: string; price_cents: number }>`
      select id, name, price_cents, unit, count from plans where id = ${sale.planId} and active`;
    if (!plan) throw new Rule("Ese plan ya no está a la venta. Elige otro.");

    const price = sale.priceCents ?? plan.price_cents;
    if (price !== plan.price_cents) ownerOnly(staff);
    const paid = sale.payment?.amountCents === "full" ? price : (sale.payment?.amountCents ?? 0);
    if (paid > price) throw new Rule(`El pago no puede pasar de ${pesos(price)}.`, "amount");

    const previous = await runningUntil(sql, sale.memberId);
    const start = sale.startsOn ?? nextStart(previous, today);
    if (Math.abs(daysBetween(today, start)) > 370) throw new Rule("Revisa la fecha de inicio: está a más de un año.", "startsOn");
    const anchor = anchorFor(start, previous);
    const end = lastDay(start, plan, anchor);

    const [{ id }] = await sql<{ id: number }>`
      insert into memberships (request_id, member_id, plan_id, plan_name, price_cents, unit, starts_on, ends_on, anchor_day, created_by)
      values (${sale.requestId}, ${sale.memberId}, ${plan.id}, ${plan.name}, ${price}, ${plan.unit}, ${start}, ${end},
        ${anchorAfter(plan.unit, anchor, end)}, ${staff.id})
      returning id`;
    if (price !== plan.price_cents)
      await record(sql, staff, "Precio especial", `${plan.name}: ${pesos(price)} en vez de ${pesos(plan.price_cents)}`, sale.memberId);
    const { requestId, memberId, payment } = sale;
    // A free pass has a price of zero and no payment to write down.
    const paymentId =
      payment && paid > 0
        ? await insertPayment(sql, staff, { requestId, memberId, membershipId: id, amountCents: paid, method: payment.method, reference: payment.reference }, today)
        : null;
    return { membershipId: id, paymentId, endsOn: end };
  });
}

const reasonFrom = (text: string) => {
  const reason = text.trim();
  if (reason.length < 3) throw new Rule("Escribe el motivo.", "reason");
  return reason.slice(0, 200);
};

/** Courtesy days, a pause for travel or an injury: the last day moves, and the reason stays written. */
export async function moveEnd(db: Database, staff: Staff, membershipId: number, endsOn: Day, why: string): Promise<void> {
  ownerOnly(staff);
  const reason = reasonFrom(why);
  await db.transaction(async (sql) => {
    const [before] = await sql<{ member_id: number; unit: Unit; starts_on: Day; ends_on: Day; cancelled_at: Date | null }>`
      select member_id, unit, starts_on, ends_on, cancelled_at from memberships where id = ${membershipId} for update`;
    if (!before || before.cancelled_at) throw new Rule("Esa membresía ya no está activa.");
    if (endsOn < before.starts_on) throw new Rule(`No puede vencer antes de empezar (${shortDay(before.starts_on)}).`, "endsOn");
    await sql`update memberships set ends_on = ${endsOn}, anchor_day = ${dayOfMonth(renewsOn({ endsOn, unit: before.unit }))} where id = ${membershipId}`;
    await record(sql, staff, "Vencimiento cambiado", `Ahora vence el ${shortDay(endsOn)}, antes el ${shortDay(before.ends_on)}. ${reason}`, before.member_id);
  });
}

/** Undoes a sale made by mistake, with its payments, leaving both on record. */
export async function cancelMembership(db: Database, staff: Staff, membershipId: number, why: string): Promise<void> {
  ownerOnly(staff);
  const reason = reasonFrom(why);
  await db.transaction(async (sql) => {
    const [sold] = await sql<{ member_id: number; plan_name: string }>`
      update memberships set cancelled_at = now(), cancelled_by = ${staff.id}, cancel_reason = ${reason}
      where id = ${membershipId} and cancelled_at is null returning member_id, plan_name`;
    if (!sold) throw new Rule("Esa membresía ya estaba anulada.");
    const voided = await sql<{ amount_cents: number }>`
      update payments set voided_at = now(), voided_by = ${staff.id}, void_reason = ${reason}
      where membership_id = ${membershipId} and voided_at is null returning amount_cents`;
    const returned = voided.reduce((sum, p) => sum + p.amount_cents, 0);
    await record(sql, staff, "Membresía anulada", `${sold.plan_name}${returned ? `, con ${pesos(returned)} en pagos` : ""}. ${reason}`, sold.member_id);
  });
}
