import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { checkIn, undoCheckIn, visitDays, visitsOn } from "@/server/gym/check-ins";
import { recentActivity } from "@/server/gym/log";
import { archiveMember, editMember, getMember, listMembers, samePhone } from "@/server/gym/members";
import { cancelMembership, membershipsOf, moveEnd, sell } from "@/server/gym/memberships";
import { compose, dueMembers, logMessage, messagesOf, saveTemplate, templates } from "@/server/gym/messages";
import { monthlyTotals, pay, paymentsBetween, paymentsOf, totals, voidPayment } from "@/server/gym/payments";
import { listPlans, savePlan, setPlanActive } from "@/server/gym/plans";
import { DEFAULT_TEMPLATES } from "@/lib/templates";
import { enroll, openGym, sale, sellOn, TODAY } from "./support/gym";

let gym: Awaited<ReturnType<typeof openGym>>;
beforeEach(async () => void (gym = await openGym()));

const cash = (amountCents: number) => ({ amountCents, method: "cash" as const, reference: null });

describe("selling and renewing", () => {
  it("starts today, and a renewal picks up where the last one ends", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    expect(await sellOn(db, desk, "2026-12-01", ana, plans.Mensual)).toBe("2027-01-01");
    expect(await sellOn(db, desk, TODAY, ana, plans.Mensual)).toBe("2027-02-01");
    expect(await sellOn(db, desk, "2027-02-10", ana, plans.Mensual)).toBe("2027-03-10");
    expect((await getMember(db.sql, ana, TODAY))?.standing).toEqual({ state: "active", until: "2027-02-01", days: 34 });
  });

  it("brings someone who pays on the 31st back to the 31st after February", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    expect(await sellOn(db, desk, "2027-01-31", ana, plans.Mensual)).toBe("2027-02-28");
    expect(await sellOn(db, desk, "2027-02-27", ana, plans.Mensual)).toBe("2027-03-31");
    expect(await sellOn(db, desk, "2027-03-31", ana, plans.Mensual)).toBe("2027-04-30");
  });

  it("gives every day of a plan counted in days, renewal after renewal", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    expect(await sellOn(db, desk, TODAY, ana, plans.Quincenal)).toBe("2027-01-12"); // 29 Dec to 12 Jan: 15 days
    expect(await sellOn(db, desk, TODAY, ana, plans.Quincenal)).toBe("2027-01-27"); // 13 to 27 Jan: 15 more
    expect((await getMember(db.sql, ana, TODAY))?.standing.until).toBe("2027-01-27");
    expect(await sellOn(db, desk, "2027-01-20", ana, plans.Mensual)).toBe("2027-02-28"); // From the 28th
  });

  it("sells once when the form is sent twice, even at the same time", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const one = sale(ana, plans.Mensual, { payment: cash(150_000) });
    const results = await Promise.all([sell(db, desk, one, TODAY), sell(db, desk, one, TODAY), sell(db, desk, one, TODAY)]);
    expect(new Set(results.map((r) => r.membershipId)).size).toBe(1);
    expect(await membershipsOf(db.sql, ana)).toHaveLength(1);
    expect(await paymentsOf(db.sql, ana)).toHaveLength(1);
  });

  it("charges the price of the moment when paid in full, and nothing for a free pass", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const full = { ...cash(0), amountCents: "full" as const };
    const { paymentId } = await sell(db, desk, sale(ana, plans.Mensual, { payment: full }), TODAY);
    expect(await paymentsOf(db.sql, ana)).toMatchObject([{ id: paymentId, amountCents: 150_000 }]);
    const free = await sell(db, owner, sale(ana, plans["Pase de un día"], { priceCents: 0, payment: full }), TODAY);
    expect(free.paymentId).toBeNull();
    expect((await getMember(db.sql, ana, TODAY))?.owed).toBe(0);
  });

  it("leaves nothing half done when the payment is refused", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await expect(sell(db, desk, sale(ana, plans.Mensual, { payment: cash(150_001) }), TODAY)).rejects.toThrow("no puede pasar de RD$1,500");
    expect(await membershipsOf(db.sql, ana)).toEqual([]);
  });

  it("lets only the owner change a price, and writes it down", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await expect(sell(db, desk, sale(ana, plans.Mensual, { priceCents: 100_000 }), TODAY)).rejects.toThrow("Solo el dueño");
    await sell(db, owner, sale(ana, plans.Mensual, { priceCents: 100_000 }), TODAY);
    expect((await recentActivity(db.sql))[0]).toMatchObject({ action: "Precio especial", detail: "Mensual: RD$1,000 en vez de RD$1,500", member: "Ana Pérez" });
  });

  it("keeps what was sold when the plan changes later", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, TODAY, ana, plans.Mensual);
    await savePlan(db, owner, plans.Mensual, { name: "Mensual 2027", priceCents: 200_000, unit: "month", count: 1 });
    expect((await membershipsOf(db.sql, ana))[0]).toMatchObject({ plan: "Mensual", priceCents: 150_000 });
    await setPlanActive(db, owner, plans.Mensual, false);
    await expect(sellOn(db, desk, TODAY, ana, plans.Mensual)).rejects.toThrow("ya no está a la venta");
    expect((await listPlans(db.sql, { active: true })).map((p) => p.name)).toEqual(["Pase de un día", "Quincenal"].sort((a, b) => a.localeCompare(b)));
  });

  it("refuses a start date that must be a typo", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await expect(sellOn(db, desk, TODAY, ana, plans.Mensual, { startsOn: "2062-12-29" })).rejects.toThrow("más de un año");
    expect(await sellOn(db, desk, TODAY, ana, plans.Mensual, { startsOn: "2027-01-04" })).toBe("2027-02-04");
    expect((await getMember(db.sql, ana, TODAY))?.standing).toMatchObject({ state: "upcoming", days: 6 });
  });
});

describe("payments", () => {
  it("lets someone pay in parts, and never more than they owe", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const { membershipId } = await sell(db, desk, sale(ana, plans.Mensual, { payment: cash(50_000) }), TODAY);
    expect((await getMember(db.sql, ana, TODAY))?.owed).toBe(100_000);
    await expect(pay(db, desk, { requestId: randomUUID(), membershipId, ...cash(100_001) }, TODAY)).rejects.toThrow("Solo debe RD$1,000");
    const requestId = randomUUID();
    const twice = await Promise.all([1, 2].map(() => pay(db, desk, { requestId, membershipId, ...cash(60_000) }, TODAY)));
    expect(twice[0]).toMatchObject({ memberId: ana, owed: 40_000 });
    expect(twice[1]).toEqual(twice[0]);
    expect((await pay(db, desk, { requestId: randomUUID(), membershipId, ...cash(40_000) }, TODAY)).owed).toBe(0);
    await expect(pay(db, desk, { requestId: randomUUID(), membershipId, ...cash(1) }, TODAY)).rejects.toThrow("ya está pagada");
  });

  it("cannot be edited or deleted, not even from the database", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sell(db, desk, sale(ana, plans.Mensual, { payment: cash(150_000) }), TODAY);
    await expect(db.sql`update payments set amount_cents = 1`).rejects.toThrow("cannot be changed");
    await expect(db.sql`delete from payments`).rejects.toThrow("cannot be deleted");
  });

  it("are voided only by the owner, with a reason, once, and leave the total", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sell(db, desk, sale(ana, plans.Mensual, { payment: cash(150_000) }), TODAY);
    const [{ id }] = await paymentsOf(db.sql, ana);
    await expect(voidPayment(db, desk, id, "Error")).rejects.toThrow("Solo el dueño");
    await expect(voidPayment(db, owner, id, " ")).rejects.toThrow("Escribe el motivo");
    await voidPayment(db, owner, id, "Era de otra persona");
    await expect(voidPayment(db, owner, id, "Otra vez")).rejects.toThrow("ya estaba anulado");
    const day = await paymentsBetween(db.sql, TODAY, TODAY);
    expect(day[0].voided).toEqual({ by: "Dueño", reason: "Era de otra persona" });
    expect(totals(day)).toEqual({ cash: 0, transfer: 0, card: 0, all: 0 });
    expect((await getMember(db.sql, ana, TODAY))?.owed).toBe(150_000);
  });

  it("add up by day, by way of paying and by month", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, "2026-11-20", ana, plans.Mensual, { payment: cash(150_000) });
    await sellOn(db, desk, TODAY, ana, plans.Mensual, { payment: { ...cash(100_000), method: "transfer", reference: "0231" } });
    await sellOn(db, desk, TODAY, ana, plans["Pase de un día"], { payment: { ...cash(20_000), method: "card" } });
    expect(totals(await paymentsBetween(db.sql, TODAY, TODAY))).toEqual({ cash: 0, transfer: 100_000, card: 20_000, all: 120_000 });
    expect((await monthlyTotals(db.sql, TODAY, 3)).map((m) => [m.month, m.cents])).toEqual([["2026-10-01", 0], ["2026-11-01", 150_000], ["2026-12-01", 120_000]]);
  });
});

describe("what only the owner can undo", () => {
  it("moves an end date with a reason, and the next renewal follows it", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const { membershipId } = await sell(db, desk, sale(ana, plans.Mensual), TODAY);
    await expect(moveEnd(db, desk, membershipId, "2027-02-05", "Viaje")).rejects.toThrow("Solo el dueño");
    await expect(moveEnd(db, owner, membershipId, "2026-12-01", "Viaje")).rejects.toThrow("No puede vencer antes de empezar");
    await moveEnd(db, owner, membershipId, "2027-02-05", "Estuvo de viaje");
    expect(await sellOn(db, desk, TODAY, ana, plans.Mensual)).toBe("2027-03-05");
    expect((await recentActivity(db.sql))[0].detail).toBe("Ahora vence el 5 feb 2027, antes el 29 ene 2027. Estuvo de viaje");
  });

  it("cancels a sale together with its payments", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const { membershipId } = await sell(db, desk, sale(ana, plans.Mensual, { payment: cash(150_000) }), TODAY);
    await expect(cancelMembership(db, desk, membershipId, "Error")).rejects.toThrow("Solo el dueño");
    await cancelMembership(db, owner, membershipId, "Se cobró por error");
    const member = await getMember(db.sql, ana, TODAY);
    expect([member?.standing.state, member?.owed]).toEqual(["none", 0]);
    expect((await paymentsOf(db.sql, ana))[0].voided?.reason).toBe("Se cobró por error");
    await expect(cancelMembership(db, owner, membershipId, "Otra vez")).rejects.toThrow("ya estaba anulada");
    await expect(pay(db, desk, { requestId: randomUUID(), membershipId, ...cash(100) }, TODAY)).rejects.toThrow("ya no está activa");
  });

  it("archives someone without touching the books", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, TODAY, ana, plans.Mensual, { payment: cash(150_000) });
    await archiveMember(db, owner, ana, true);
    expect((await listMembers(db.sql, {}, TODAY)).total).toBe(0);
    expect(totals(await paymentsBetween(db.sql, TODAY, TODAY)).all).toBe(150_000);
    await expect(sellOn(db, desk, TODAY, ana, plans.Mensual)).rejects.toThrow("archivado");
    await expect(checkIn(db, desk, ana, { force: true }, TODAY)).rejects.toThrow("no existe");
    await archiveMember(db, owner, ana, false);
    expect((await listMembers(db.sql, {}, TODAY)).total).toBe(1);
  });
});

describe("the front desk", () => {
  it("finds people by name, phone or number, whatever the accents", async () => {
    const { db, desk } = gym;
    const jose = await enroll(db, desk, "José Ángel Núñez", { phone: "18095551234" });
    await enroll(db, desk, "Josefina Peña", { phone: "18295550000" });
    const find = async (text: string) => (await listMembers(db.sql, { text }, TODAY)).rows.map((m) => m.name);
    await enroll(db, desk, "Belén Joseph");
    await enroll(db, desk, "Ana Majose");
    expect(await find("jose")).toEqual(["Belén Joseph", "José Ángel Núñez", "Josefina Peña", "Ana Majose"]);
    expect(await find("NUÑEZ jose")).toEqual(["José Ángel Núñez"]);
    expect(await find("pena")).toEqual(["Josefina Peña"]);
    expect(await find("555-1234")).toEqual(["José Ángel Núñez"]);
    expect(await find("(809) 555-1234")).toEqual(["José Ángel Núñez"]);
    expect(await find(String(jose))).toEqual(["José Ángel Núñez"]);
    expect(await find(`#${jose}`)).toEqual(["José Ángel Núñez"]);
    expect(await find("%")).toEqual([]);
    expect(await find("' or 1=1 --")).toEqual([]);
  });

  it("narrows the list by how people stand", async () => {
    const { db, desk, plans } = gym;
    const add = async (name: string, day: string | null, paid = 150_000) => {
      const id = await enroll(db, desk, name);
      if (day) await sellOn(db, desk, day, id, plans.Mensual, { payment: paid ? cash(paid) : null });
    };
    await add("Activa", "2026-12-20");
    await add("Pronto", "2026-12-02");
    await add("Hoy", "2026-11-29", 0);
    await add("Vencida", "2026-11-10");
    await add("Nueva", null);
    const names = async (filter: Parameters<typeof listMembers>[1]["filter"]) => (await listMembers(db.sql, { filter }, TODAY)).rows.map((m) => m.name);
    expect(await names("all")).toEqual(["Activa", "Hoy", "Nueva", "Pronto", "Vencida"]);
    expect(await names("current")).toEqual(["Activa", "Hoy", "Pronto"]);
    expect(await names("soon")).toEqual(["Hoy", "Pronto"]);
    expect(await names("expired")).toEqual(["Vencida"]);
    expect(await names("none")).toEqual(["Nueva"]);
    expect(await names("owing")).toEqual(["Hoy"]);
    const second = await listMembers(db.sql, { limit: 2, page: 2 }, TODAY);
    expect([second.total, second.rows.map((m) => m.name)]).toEqual([5, ["Nueva", "Pronto"]]);
  });

  it("lets in who is paid up, stops who is not, and notes an exception", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, "2026-11-29", ana, plans.Mensual);
    const luis = await enroll(db, desk, "Luis Gil");
    await sellOn(db, desk, "2026-11-10", luis, plans.Mensual);

    expect(await checkIn(db, desk, ana, { force: false }, TODAY)).toMatchObject({ result: "in", name: "Ana Pérez", standing: { state: "today" }, owed: 150_000 });
    expect((await checkIn(db, desk, ana, { force: false }, TODAY)).result).toBe("repeated");
    expect((await checkIn(db, desk, luis, { force: false }, TODAY)).result).toBe("stopped");
    expect(await visitsOn(db.sql, TODAY)).toHaveLength(1);
    expect((await checkIn(db, desk, luis, { force: true }, TODAY)).result).toBe("in");
    const visits = await visitsOn(db.sql, TODAY);
    expect(visits.map((v) => [v.name, v.state])).toEqual([["Luis Gil", "expired"], ["Ana Pérez", "today"]]);
    await undoCheckIn(db, desk, visits[0].id, TODAY);
    expect(await visitDays(db.sql, luis, "2026-01-01")).toEqual([]);
    expect(await visitDays(db.sql, ana, "2026-01-01")).toEqual([TODAY]);
    await expect(undoCheckIn(db, desk, visits[1].id, addDays(TODAY, 1))).rejects.toThrow("Solo se puede quitar una entrada de hoy");
  });

  it("asks before two people share a phone, and records changes to the data", async () => {
    const { db, desk } = gym;
    const ana = await enroll(db, desk, "Ana Pérez", { phone: "18095551234", whatsappOk: true });
    expect(await samePhone(db.sql, "18095551234", null)).toEqual({ id: ana, name: "Ana Pérez" });
    expect(await samePhone(db.sql, "18095551234", ana)).toBeNull();
    const input = { name: "Ana P. Gómez", phone: "18095551234", whatsappOk: false, birthday: "1990-02-28", emergencyContact: null, notes: "Rodilla" };
    await editMember(db, desk, ana, input);
    expect(await getMember(db.sql, ana, TODAY)).toMatchObject({ name: "Ana P. Gómez", whatsappOk: false, birthday: "1990-02-28", notes: "Rodilla" });
    expect((await recentActivity(db.sql))[0]).toMatchObject({ staff: "Recepción", detail: "Nombre: Ana P. Gómez, antes Ana Pérez" });
  });
});

describe("reminders", () => {
  it("gathers who is due, soonest first, and remembers who was told", async () => {
    const { db, desk, owner, plans } = gym;
    const add = async (name: string, day: string) => {
      const id = await enroll(db, desk, name);
      await sellOn(db, desk, day, id, plans.Mensual);
      return id;
    };
    await add("En 6 días", "2026-12-04");
    const mia = await add("Mañana", "2026-11-30");
    await add("Hoy", "2026-11-29");
    await add("Ayer", "2026-11-28");
    await add("Hace un mes", "2026-10-31");
    await add("Hace mucho", "2026-08-01");
    await add("Falta mucho", "2026-12-28");
    const due = await dueMembers(db.sql, TODAY);
    expect([due.today, due.ahead, due.behind].map((g) => g.map((m) => m.name))).toEqual([["Hoy"], ["Mañana", "En 6 días"], ["Ayer", "Hace un mes"]]);

    const [next] = due.ahead;
    const body = compose(await templates(db.sql), "soon", next);
    expect(body).toBe("Hola, Mañana. Tu membresía en DIPE vence el 30 dic 2026 (mañana). Puedes renovarla en recepción o responder a este mensaje.");
    await logMessage(db, desk, mia, "soon", body);
    expect((await dueMembers(db.sql, TODAY)).ahead[0].reminded).toBeInstanceOf(Date);
    expect(await messagesOf(db.sql, mia)).toMatchObject([{ kind: "soon", by: "Recepción" }]);

    await expect(saveTemplate(db, desk, "soon", "Hola, {nombre}, renueva.")).rejects.toThrow("Solo el dueño");
    await expect(saveTemplate(db, owner, "soon", "Hola, {nombre}, vence {feca}.")).rejects.toThrow("{feca} no es un dato");
    await saveTemplate(db, owner, "soon", "Epa, {nombre}, renueva antes del {fecha}.");
    expect(compose(await templates(db.sql), "soon", next)).toBe("Epa, Mañana, renueva antes del 30 dic 2026.");
    expect((await templates(db.sql)).today).toContain("vence hoy");
    const receipt = compose(await templates(db.sql), "receipt", { ...next, owed: 50_000 }, { monto: "RD$1,000" });
    expect(receipt).toContain("tu pago de RD$1,000 por el plan Mensual");
    expect(receipt).toContain("Te queda por pagar RD$500.");
    await saveTemplate(db, owner, "today", "Hoy es el día, {nombre}.");
    await saveTemplate(db, owner, "soon", DEFAULT_TEMPLATES.soon);
    expect(await db.sql`select value from settings`).toEqual([{ value: { today: "Hoy es el día, {nombre}." } }]);
  });
});
