import { addDays, dayOfMonth, daysBetween, shortDay, type Day } from "@/lib/dates";
import { anchorAfter, anchorFor, isDayPass, lastDay, nextStart, renewsOn, type Length, type Run, type Unit } from "@/lib/membership";
import { pesos } from "@/lib/money";
import type { Database, Sql } from "../db";
import { balanceOf, holdMember, reasonFrom, undo } from "./account";
import { checkInWith, type Entry } from "./check-ins";
import { record } from "./log";
import { insertPayment, type Method } from "./payments";
import { Rule, ownerOnly, type Staff } from "./rule";

export type Membership = {
  id: number;
  plan: string;
  priceCents: number;
  startsOn: Day;
  endsOn: Day;
  cancelReason: string | null;
  /** Came with the list the gym kept before, already paid. */
  imported: boolean;
};

/** What someone has bought to last weeks or months. Single days are left to their account. */
export const membershipsOf = (sql: Sql, memberId: number) =>
  sql<Membership>`
    select id, plan_name as plan, price_cents as "priceCents", starts_on as "startsOn", ends_on as "endsOn", cancel_reason as "cancelReason", imported
    from memberships where member_id = ${memberId} and not day_pass order by starts_on desc, id desc`;

/** The last day already paid for, which is where a renewal picks up. */
export async function runningUntil(sql: Sql, memberId: number): Promise<Run | null> {
  const [last] = await sql<Run>`
    select ends_on as "endsOn", unit, anchor_day as anchor from memberships
    where member_id = ${memberId} and cancelled_at is null and not day_pass order by ends_on desc, id desc limit 1`;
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
  /**
   * null when nothing is paid now. "exact" is whatever is missing once their
   * account is counted: less if they had money in it, more if they owed.
   */
  payment: { amountCents: number | "exact"; method: Method; reference: string | null } | null;
};

export type Sold = { membershipId: number; paymentId: number | null; endsOn: Day };

/** More than this left over is probably a slipped finger, and worth a question. */
const MUCH = 300_000;

/** Days after a month runs out before someone paying by the day counts as a day client, and is no longer chased to renew. */
const LAPSED = 30;

/** Sells a plan inside a transaction that already holds the member. */
async function sellWith(sql: Sql, staff: Staff, sale: Sale, today: Day, { sure }: { sure: boolean }): Promise<Sold> {
  const { requestId, memberId, payment } = sale;
  const [already] = await sql<{ id: number; ends_on: Day; payment: number | null }>`
    select s.id, s.ends_on, p.id as payment from memberships s left join payments p on p.request_id = s.request_id where s.request_id = ${requestId}`;
  if (already) return { membershipId: already.id, paymentId: already.payment, endsOn: already.ends_on };

  const [plan] = await sql<Length & { id: number; name: string; price_cents: number }>`
    select id, name, price_cents, unit, count from plans where id = ${sale.planId} and active`;
  if (!plan) throw new Rule("Ese plan ya no está a la venta. Elige otro.");

  const price = sale.priceCents ?? plan.price_cents;
  if (price !== plan.price_cents) ownerOnly(staff);
  const before = await balanceOf(sql, memberId);
  const paid = payment === null ? 0 : payment.amountCents === "exact" ? Math.max(0, price - before) : payment.amountCents;
  const left = before + paid - price;
  if (payment && payment.amountCents !== "exact" && left > MUCH && !sure) throw new Rule(`Eso deja ${pesos(left)} en su fondo.`, "amount", "Sí, el monto es correcto");

  const day = isDayPass(plan);
  const previous = await runningUntil(sql, memberId);
  const start = sale.startsOn ?? (day ? today : nextStart(previous, today));
  if (Math.abs(daysBetween(today, start)) > 370) throw new Rule("Revisa la fecha de inicio: está a más de un año.", "startsOn");
  const anchor = anchorFor(start, previous);
  const end = lastDay(start, plan, anchor);

  const [{ id }] = await sql<{ id: number }>`
    insert into memberships (request_id, member_id, plan_id, plan_name, price_cents, unit, starts_on, ends_on, anchor_day, created_by)
    values (${requestId}, ${memberId}, ${plan.id}, ${plan.name}, ${price}, ${plan.unit}, ${start}, ${end},
      ${anchorAfter(plan.unit, anchor, end)}, ${staff.id})
    returning id`;
  await sql`update members set by_day = ${day && (previous === null || previous.endsOn < addDays(today, -LAPSED))} where id = ${memberId}`;
  if (price !== plan.price_cents)
    await record(sql, staff, "Precio especial", `${plan.name}: ${pesos(price)} en vez de ${pesos(plan.price_cents)}`, memberId);
  const paymentId =
    payment && paid > 0
      ? await insertPayment(sql, staff, { requestId, memberId, membershipId: id, amountCents: paid, method: payment.method, reference: payment.reference }, today)
      : null;
  return { membershipId: id, paymentId, endsOn: end };
}

/** Sells a plan and, if asked, marks the entry of whoever just paid. */
export async function sell(db: Database, staff: Staff, sale: Sale, today: Day, { enter = false, sure = false } = {}): Promise<Sold> {
  return db.transaction(async (sql) => {
    await holdMember(sql, sale.memberId);
    const sold = await sellWith(sql, staff, sale, today, { sure });
    if (enter) await checkInWith(sql, staff, sale.memberId, { force: false }, today);
    return sold;
  });
}

/** What is left to pay for something once the money in an account is used. */
export const missing = (priceCents: number, balance: number) => Math.max(0, priceCents - Math.max(0, balance));

export type DaySale = { requestId: string; memberId: number; /** Lets them in now and writes the day down as owed. */ owe: boolean };

/**
 * What the desk does most: charge one day and let the person in. Money in their
 * account goes first, and only what is missing is paid, in cash.
 */
export async function sellDay(db: Database, staff: Staff, { requestId, memberId, owe }: DaySale, today: Day): Promise<Sold & { entry: Entry; paidCents: number }> {
  return db.transaction(async (sql) => {
    await holdMember(sql, memberId);
    const [plan] = await sql<{ id: number; price_cents: number }>`
      select id, price_cents from plans where active and unit = 'day' and count = 1 order by joining, price_cents, id limit 1`;
    if (!plan) throw new Rule("No hay un pase por día a la venta. El dueño lo crea en Planes.");
    // A debt is not settled by surprise: this button charges the day and nothing else.
    const due = missing(plan.price_cents, await balanceOf(sql, memberId));
    const payment = due > 0 && !owe ? { amountCents: due, method: "cash" as const, reference: null } : null;
    const sold = await sellWith(sql, staff, { requestId, memberId, planId: plan.id, startsOn: today, priceCents: null, payment }, today, { sure: true });
    return { ...sold, entry: await checkInWith(sql, staff, memberId, { force: false }, today), paidCents: payment?.amountCents ?? 0 };
  });
}

/** Minutes the desk has to take back a day it has just charged by mistake. */
const SLIP = 15;

/** Undoes a day charged a moment ago by the same person, with its payment and its entry. */
export async function undoDay(db: Database, staff: Staff, membershipId: number, today: Day): Promise<void> {
  await db.transaction(async (sql) => {
    const [sold] = await sql<{ member_id: number }>`
      select member_id from memberships
      where id = ${membershipId} and day_pass and cancelled_at is null and created_by = ${staff.id} and created_at > now() - make_interval(mins => ${SLIP}) for update`;
    if (!sold) throw new Rule("Ya no se puede deshacer desde aquí. El dueño puede anularlo en la ficha.");
    await undo(sql, staff, { kind: "sale", id: membershipId }, true, "Deshecho al momento");
    await sql`
      delete from check_ins where id = (
        select id from check_ins where member_id = ${sold.member_id} and day = ${today} and at > now() - make_interval(mins => ${SLIP}) order by id desc limit 1)`;
  });
}

/** Courtesy days, a pause for travel or an injury: the last day moves, and the reason stays written. */
export async function moveEnd(db: Database, staff: Staff, membershipId: number, endsOn: Day, why: string): Promise<void> {
  ownerOnly(staff);
  const reason = reasonFrom(why);
  await db.transaction(async (sql) => {
    const [before] = await sql<{ member_id: number; unit: Unit; starts_on: Day; ends_on: Day; gone: boolean }>`
      select member_id, unit, starts_on, ends_on, cancelled_at is not null as gone from memberships where id = ${membershipId} for update`;
    if (!before || before.gone) throw new Rule("Esa mensualidad está anulada.");
    if (endsOn < before.starts_on) throw new Rule(`No puede vencer antes de empezar (${shortDay(before.starts_on)}).`, "endsOn");
    await sql`update memberships set ends_on = ${endsOn}, anchor_day = ${dayOfMonth(renewsOn({ endsOn, unit: before.unit }))} where id = ${membershipId}`;
    await record(sql, staff, "Vencimiento cambiado", `Ahora vence el ${shortDay(endsOn)}, antes el ${shortDay(before.ends_on)}. ${reason}`, before.member_id);
  });
}
