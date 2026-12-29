"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { timeOf } from "@/lib/dates";
import { inWords, mayTrain } from "@/lib/membership";
import { pesos } from "@/lib/money";
import { showPhone } from "@/lib/phone";
import { isKind } from "@/lib/templates";
import { answer, enter, type Desk, type Reply } from "@/server/auth/session";
import { checkIn, undoCheckIn, type Entry } from "@/server/gym/check-ins";
import { samePhone, savePhone } from "@/server/gym/members";
import { missing, sellDay, undoDay } from "@/server/gym/memberships";
import { logMessage } from "@/server/gym/messages";
import { dayPlan, listPlans, monthPlan } from "@/server/gym/plans";
import { Rule } from "@/server/gym/rule";
import { read } from "../read";
import { daysLeft, toneOf, type Tone } from "../tone";

export type Outcome = {
  id: number;
  name: string;
  result: "in" | "repeated" | "stopped";
  /** What happened, then how the client stands. */
  lines: string[];
  /** What the team wrote down about them: an injury, a transfer on its way. */
  notes: string | null;
  tone: Tone;
  /** Days to load on the bar, or null for whoever pays by the day. */
  days: number | null;
  /** The button that charges a day and lets them in, when that is an option. */
  day: string | null;
  /** The button that sells a month. */
  month: string | null;
  /** Whether paying by the day is what they usually do, or a month is. */
  usual: "day" | "month";
  /** A day just charged, which can still be taken back. */
  undo: number | null;
  askPhone: boolean;
};
type Failed = { error: string };

/** Runs something the front desk asked for, and says what went wrong in words. */
async function attempt<T>(work: () => Promise<T>): Promise<T | Failed> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Rule) return { error: error.message };
    console.error(error);
    return { error: "No se pudo guardar. Revisa la conexión y prueba otra vez." };
  }
}

const idFrom = (value: number) => {
  if (!Number.isInteger(value) || value < 1) throw new Rule("Ese cliente no existe.");
  return value;
};

async function describe({ sql }: Desk, id: number, entry: Entry, first: string, undo: number | null): Promise<Outcome> {
  const { standing, balance, notes, result } = entry;
  const { state } = standing;
  const stopped = result === "stopped";
  const plans = stopped ? await listPlans(sql, { active: true }) : [];
  const price = dayPlan(plans)?.priceCents ?? null;
  const due = price === null ? 0 : missing(price, balance);
  const byDay = state === "daily" || state === "none" || state === "paid";
  /** Someone with no plan and a whole month in their account has paid for it already. */
  const monthReady = state === "none" && balance > 0 && balance >= (monthPlan(plans)?.priceCents ?? Infinity);
  return {
    id,
    name: entry.name,
    result,
    lines: [
      `${first} ${inWords(standing)}.`,
      ...(entry.birthday ? ["Hoy cumple años."] : []),
      ...(balance < 0 ? [`Debe ${pesos(-balance)}.`] : balance > 0 ? [`Tiene ${pesos(balance)} en su fondo.`] : []),
    ].map((line) => line.trim()),
    notes,
    // Red stops someone whose month ran out. Whoever pays by the day only has to pay.
    tone: mayTrain(standing) ? toneOf(state) : byDay ? "soon" : "bad",
    days: byDay ? null : daysLeft(standing),
    day: price === null ? null : due === 0 ? "Descontar el día de su fondo" : due < price ? `Cobrar ${pesos(due)} y usar su fondo` : `Cobrar día, ${pesos(price)}`,
    month: stopped || state === "soon" || state === "today" ? (byDay ? "Vender mensualidad" : "Renovar") : null,
    usual: byDay && !monthReady ? "day" : "month",
    undo,
    askPhone: !stopped && !entry.hasPhone,
  };
}

/** Marks an entry from the front desk. `force` lets in someone who is not paid up. */
export async function markEntry(memberId: number, force: boolean): Promise<Outcome | Failed> {
  return attempt(async () => {
    const desk = await enter();
    const entry = await checkIn(desk.db, desk.staff, idFrom(memberId), { force: force === true }, desk.today);
    if (entry.result === "in") refresh();
    const { state } = entry.standing;
    const first =
      entry.result === "in"
        ? "Entrada marcada."
        : entry.result === "repeated"
          ? `Ya marcó entrada hoy, a las ${timeOf(entry.at)}`
          : state === "upcoming"
            ? "Su mensualidad todavía no empieza."
            : state === "expired"
              ? "No está al día."
              : "";
    return describe(desk, memberId, entry, first, null);
  });
}

/** Charges one day and marks the entry, all at once. */
export async function chargeDay(memberId: number, requestId: string, owe: boolean): Promise<Outcome | Failed> {
  return attempt(async () => {
    const desk = await enter();
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new Rule("Falta un dato. Recarga la página y prueba otra vez.");
    const sold = await sellDay(desk.db, desk.staff, { requestId, memberId: idFrom(memberId), owe: owe === true }, desk.today);
    refresh();
    const first = sold.paidCents > 0 ? `Cobrado: ${pesos(sold.paidCents)}. Entrada marcada.` : owe && sold.entry.balance < 0 ? "Entrada marcada. El día quedó por cobrar." : "Día descontado de su fondo. Entrada marcada.";
    const outcome = await describe(desk, memberId, sold.entry, "", sold.membershipId);
    return { ...outcome, lines: [first, ...outcome.lines.slice(1)] };
  });
}

/** Takes back a day charged by mistake a moment ago. */
export async function takeBackDay(membershipId: number): Promise<{ ok: true } | Failed> {
  return attempt(async () => {
    const { db, staff, today } = await enter();
    await undoDay(db, staff, idFrom(membershipId), today);
    refresh();
    return { ok: true as const };
  });
}

/** Notes the phone of someone who had none, asked for as they come in. */
export async function notePhone(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, sql } = await enter();
    const f = read(form);
    const id = f.id("id");
    const phone = f.phone("phone");
    if (!phone) throw new Rule("Escribe su teléfono.", "phone");
    const other = f.flag("confirm") ? null : await samePhone(sql, phone, id);
    if (other) throw new Rule(`El ${showPhone(phone)} ya es de ${other.name} (${other.id}).`, "phone", "Es otra persona, guardar igual");
    await savePhone(db, id, phone, f.flag("whatsapp"));
    refresh();
    return { ok: `Guardado: ${showPhone(phone)}.` };
  });
}

export async function undoEntry(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff, today } = await enter();
    await undoCheckIn(db, staff, read(form).id("id"), today);
    refresh();
  });
}

export async function noteMessage(memberId: number, kind: string, body: string): Promise<void> {
  const { db, staff } = await enter();
  if (!Number.isInteger(memberId) || !isKind(kind) || typeof body !== "string") return;
  await logMessage(db, staff, memberId, kind, body);
  refresh();
}
