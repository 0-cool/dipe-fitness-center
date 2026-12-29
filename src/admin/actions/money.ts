"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { UNITS, type Unit } from "@/lib/membership";
import { answer, enter, type Reply } from "@/server/auth/session";
import { cancelMembership, moveEnd, sell } from "@/server/gym/memberships";
import { METHODS, pay, voidPayment, type Method } from "@/server/gym/payments";
import { savePlan, setPlanActive } from "@/server/gym/plans";
import { Rule } from "@/server/gym/rule";
import { read } from "../read";

const methods = Object.keys(METHODS) as Method[];

export async function sellPlan(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff, today } = await enter();
    const f = read(form);
    const memberId = f.id("memberId");
    if (!f.raw("planId")) throw new Rule("Elige un plan.", "planId");
    const how = f.one("how", ["full", "part", "later"]);
    const priceCents = f.raw("price") ? f.cents("price", { zero: true }) : null;
    const { paymentId, membershipId } = await sell(
      db,
      staff,
      {
        requestId: f.uuid("requestId"),
        memberId,
        planId: f.id("planId"),
        startsOn: f.day("startsOn"),
        priceCents,
        payment:
          how === "later"
            ? null
            : {
                // The full price is worked out when selling, not taken from the screen.
                amountCents: how === "full" ? "full" : f.cents("amount"),
                method: f.one("method", methods, "Elige cómo pagó."),
                reference: f.optional("reference", 60),
              },
      },
      today,
    );
    redirect(`/admin/clientes/${memberId}?${paymentId ? `recibo=${paymentId}` : `venta=${membershipId}`}`);
  });
}

export async function payDebt(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff, today } = await enter();
    const f = read(form);
    const { memberId, paymentId } = await pay(
      db,
      staff,
      {
        requestId: f.uuid("requestId"),
        membershipId: f.id("membershipId"),
        amountCents: f.cents("amount"),
        method: f.one("method", methods, "Elige cómo pagó."),
        reference: f.optional("reference", 60),
      },
      today,
    );
    redirect(`/admin/clientes/${memberId}?recibo=${paymentId}`);
  });
}

export async function undoPayment(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await voidPayment(db, staff, f.id("id"), f.line("reason", 200));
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

export async function undoSale(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await cancelMembership(db, staff, f.id("id"), f.line("reason", 200));
    refresh();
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
    await savePlan(db, staff, id, { name, priceCents: f.cents("price", { zero: true }), count, unit: f.one("unit", Object.keys(UNITS) as Unit[]) });
    refresh();
    return { ok: id ? "Plan guardado." : `${name} ya está a la venta.` };
  });
}

export async function setPlanOnSale(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await setPlanActive(db, staff, f.id("id"), f.one("active", ["yes", "no"]) === "yes");
    refresh();
  });
}
