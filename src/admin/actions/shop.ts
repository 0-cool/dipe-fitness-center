"use server";

import { refresh } from "next/cache";
import { pesos } from "@/lib/money";
import { answer, enter, type Reply } from "@/server/auth/session";
import { METHODS, type Method } from "@/server/gym/payments";
import { saveProduct, setProductActive } from "@/server/gym/products";
import { Rule } from "@/server/gym/rule";
import { sellItems, undoSale, voidSale, type Ticket } from "@/server/gym/sales";
import { attempt, type Failed } from "../attempt";
import { broken, isUuid, read } from "../read";

/** A sale just made, in words. */
export type SoldNow = { id: number; title: string; detail: string };

const HOW: Record<Method, string> = { cash: "en efectivo", transfer: "por transferencia", card: "con tarjeta" };

const isWhole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0 && value < 2 ** 31;
const isMethod = (value: unknown): value is Method => typeof value === "string" && Object.hasOwn(METHODS, value);

/** Puts together a ticket from something anyone could have written by hand: nothing in it is trusted. */
function ticketFrom(input: unknown): Ticket {
  const { requestId, lines, to } = Object(input) as Record<string, unknown>;
  const { memberId } = Object(to) as Record<string, unknown>;
  if (!isUuid(requestId) || !Array.isArray(lines)) throw broken();
  if (!isMethod(to) && !isWhole(memberId)) throw broken();
  return {
    requestId,
    to: isMethod(to) ? to : { memberId: memberId as number },
    lines: lines.map((line) => {
      const { productId, name, quantity, priceCents } = Object(line) as Record<string, unknown>;
      if (!isWhole(quantity) || !isWhole(priceCents)) throw broken();
      if (isWhole(productId)) return { productId, quantity, priceCents };
      if (typeof name !== "string") throw broken();
      return { name: name.slice(0, 60), quantity, priceCents };
    }),
  };
}

export async function sellAtCounter(ticket: Ticket): Promise<SoldNow | Failed> {
  return attempt(async () => {
    const { db, staff, today } = await enter();
    const { id, concept, totalCents, method, member } = await sellItems(db, staff, ticketFrom(ticket), today).catch((error) => {
      // A price may have just changed, and the screen has to show the new one.
      if (error instanceof Rule) refresh();
      throw error;
    });
    refresh();
    if (!member) return { id, title: `Vendido: ${concept}.`, detail: `${pesos(totalCents)}${method ? ` ${HOW[method]}` : ""}.` };
    const left = member.balance < 0 ? `Debe ${pesos(-member.balance)}.` : `Quedan ${pesos(member.balance)} en su fondo.`;
    return { id, title: `Anotado a ${member.name}: ${concept}.`, detail: `${pesos(totalCents)}. ${left}` };
  });
}

/** Takes back a sale made a moment ago. */
export async function takeBackSale(id: number): Promise<{ ok: true } | Failed> {
  return attempt(async () => {
    const { db, staff } = await enter();
    if (!isWhole(id)) throw broken();
    await undoSale(db, staff, id);
    refresh();
    return { ok: true as const };
  });
}

/** The same, from the list of what was sold today. */
export async function undoFreshSale(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    await undoSale(db, staff, read(form).id("id"));
    refresh();
  });
}

export async function cancelSale(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await voidSale(db, staff, f.id("id"), f.line("reason", 200));
    refresh();
  });
}

export async function storeProduct(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    const name = f.line("name", 40);
    if (name.length < 2) throw new Rule("Escribe cómo se llama.", "name");
    const id = f.raw("id") ? f.id("id") : null;
    await saveProduct(db, staff, id, { name, priceCents: f.cents("price") });
    refresh();
    return { ok: id ? "Producto guardado." : `${name} ya está a la venta.` };
  });
}

export async function setProductOnSale(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await setProductActive(db, staff, f.id("id"), f.one("active", ["yes", "no"]) === "yes");
    refresh();
  });
}
