"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UNITS, type Unit } from "@/lib/membership";
import { pesos } from "@/lib/money";
import { answer, enter, type Reply } from "@/server/auth/session";
import { receive, take, undoMovement } from "@/server/gym/account";
import { moveEnd, sell } from "@/server/gym/memberships";
import { METHODS, type Method } from "@/server/gym/payments";
import { savePlan, setPlanActive } from "@/server/gym/plans";
import { Rule } from "@/server/gym/rule";
import { read } from "../read";

const methods = Object.keys(METHODS) as Method[];

/** The public site shows prices too, and keeps its page until told otherwise. */
const plansChanged = () => {
  revalidatePath("/");
  refresh();
};

export async function sellPlan(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff, today } = await enter();
    const f = read(form);
    const memberId = f.id("memberId");
    if (!f.raw("planId")) throw new Rule("Elige un plan.", "planId");
    const how = f.one("how", ["exact", "other", "later"]);
    const enters = f.flag("enter");
    const { paymentId, membershipId } = await sell(
      db,
      staff,
      {
        requestId: f.uuid("requestId"),
        memberId,
        planId: f.id("planId"),
        startsOn: f.day("startsOn"),
        priceCents: f.raw("price") ? f.cents("price", { zero: true }) : null,
        payment:
          how === "later"
            ? null
            : {
                // The exact amount is worked out when selling, not taken from the screen.
                amountCents: how === "exact" ? "exact" : f.cents("amount"),
                method: f.one("method", methods, "Elige cómo pagó."),
                reference: f.optional("reference", 60),
              },
      },
      today,
      { enter: enters, sure: f.flag("confirm") },
    );
    redirect(`/admin/clientes/${memberId}?${paymentId ? `recibo=${paymentId}` : `venta=${membershipId}`}${enters ? "&entro=1" : ""}`);
  });
}

/** Money for a client's account, with nothing sold. */
export async function receiveMoney(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff, today } = await enter();
    const f = read(form);
    const memberId = f.id("memberId");
    const { paymentId } = await receive(
      db,
      staff,
      { requestId: f.uuid("requestId"), memberId, amountCents: f.cents("amount"), method: f.one("method", methods, "Elige cómo pagó."), reference: f.optional("reference", 60) },
      today,
    );
    redirect(`/admin/clientes/${memberId}?recibo=${paymentId}`);
  });
}

/** Something taken on a client's account. */
export async function takeItem(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff, today } = await enter();
    const f = read(form);
    const concept = f.line("concept", 60);
    const amountCents = f.cents("amount");
    const balance = await take(db, staff, { requestId: f.uuid("requestId"), memberId: f.id("memberId"), concept, amountCents }, today);
    refresh();
    return { ok: `Anotado: ${concept}, ${pesos(amountCents)}. ${balance < 0 ? `Debe ${pesos(-balance)}.` : `Quedan ${pesos(balance)} en su fondo.`}` };
  });
}

/** Undoes a sale, a payment or something taken by mistake. */
export async function undo(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await undoMovement(db, staff, { kind: f.one("kind", ["sale", "payment", "adjustment"]), id: f.id("id") }, f.raw("money") !== "keep", f.line("reason", 200));
    refresh();
  });
}

export async function changeEnd(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    const day = f.day("endsOn");
    if (!day) throw new Rule("Elige la fecha.", "endsOn");
    await moveEnd(db, staff, f.id("id"), day, f.line("reason", 200));
    refresh();
    return { ok: "Fecha cambiada." };
  });
}

export async function storePlan(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    const name = f.line("name", 40);
    if (name.length < 2) throw new Rule("Ponle un nombre al plan.", "name");
    const count = Number(f.raw("count"));
    if (!Number.isInteger(count) || count < 1 || count > 366) throw new Rule("Escribe cuánto dura, en números.", "count");
    const id = f.raw("id") ? f.id("id") : null;
    const unit = f.one("unit", Object.keys(UNITS) as Unit[]);
    await savePlan(db, staff, id, { name, priceCents: f.cents("price", { zero: true }), count, unit, joining: f.flag("joining") });
    plansChanged();
    return { ok: id ? "Plan guardado." : `${name} ya está a la venta.` };
  });
}

export async function setPlanOnSale(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await setPlanActive(db, staff, f.id("id"), f.one("active", ["yes", "no"]) === "yes");
    plansChanged();
  });
}
