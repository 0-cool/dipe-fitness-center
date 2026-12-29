import { beforeEach, describe, expect, it } from "vitest";
import { addDays, daysInMonth } from "@/lib/dates";
import { DEFAULT_TEMPLATES } from "@/lib/templates";
import { checkIn, undoCheckIn, visitDays, visitsInMonth, visitsOn } from "@/server/gym/check-ins";
import { recentActivity } from "@/server/gym/log";
import { archiveMember, editMember, getMember, listMembers, samePhone, savePhone } from "@/server/gym/members";
import { membershipsOf, moveEnd, sell } from "@/server/gym/memberships";
import { compose, dueMembers, logMessage, messagesOf, saveTemplate, templates } from "@/server/gym/messages";
import { daysOf, monthlyTotals, parts, paymentsBetween, totals } from "@/server/gym/payments";
import { dayPlan, listPlans, monthPlan, savePlan, setPlanActive } from "@/server/gym/plans";
import { cash, enroll, openGym, sale, sellOn, TODAY } from "./support/gym";

let gym: Awaited<ReturnType<typeof openGym>>;
beforeEach(async () => void (gym = await openGym()));

describe("selling and renewing", () => {
  it("starts today, and a renewal picks up where the last one ends", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    expect(await sellOn(db, desk, "2026-12-01", ana, plans.Mensualidad)).toBe("2027-01-01");
    expect(await sellOn(db, desk, TODAY, ana, plans.Mensualidad)).toBe("2027-02-01");
    expect(await sellOn(db, desk, "2027-02-10", ana, plans.Mensualidad)).toBe("2027-03-10");
    expect((await getMember(db.sql, ana, TODAY))?.standing).toEqual({ state: "active", until: "2027-02-01", days: 34 });
  });

  it("brings someone who pays on the 31st back to the 31st after February", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    expect(await sellOn(db, desk, "2027-01-31", ana, plans.Mensualidad)).toBe("2027-02-28");
    expect(await sellOn(db, desk, "2027-02-27", ana, plans.Mensualidad)).toBe("2027-03-31");
    expect(await sellOn(db, desk, "2027-03-31", ana, plans.Mensualidad)).toBe("2027-04-30");
  });

  it("gives every day of a plan counted in days, renewal after renewal", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    expect(await sellOn(db, desk, TODAY, ana, plans.Quincenal)).toBe("2027-01-12"); // 29 Dec to 12 Jan: 15 days
    expect(await sellOn(db, desk, TODAY, ana, plans.Quincenal)).toBe("2027-01-27"); // 13 to 27 Jan: 15 more
    expect((await getMember(db.sql, ana, TODAY))?.standing.until).toBe("2027-01-27");
    expect(await sellOn(db, desk, "2027-01-20", ana, plans.Mensualidad)).toBe("2027-02-28"); // From the 28th
  });

  it("sells once when the form is sent twice, even at the same time", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const one = sale(ana, plans.Mensualidad, { payment: cash("exact") });
    const results = await Promise.all([sell(db, desk, one, TODAY), sell(db, desk, one, TODAY), sell(db, desk, one, TODAY)]);
    expect(new Set(results.map((r) => r.membershipId)).size).toBe(1);
    expect(new Set(results.map((r) => r.paymentId)).size).toBe(1);
    expect(await membershipsOf(db.sql, ana)).toHaveLength(1);
    expect(await paymentsBetween(db.sql, TODAY, TODAY)).toHaveLength(1);
  });

  it("charges nothing for a courtesy, and marks the entry of whoever pays on arriving", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const free = await sell(db, owner, sale(ana, plans["Pase por día"], { priceCents: 0, payment: cash("exact") }), TODAY);
    expect(free.paymentId).toBeNull();
    expect((await getMember(db.sql, ana, TODAY))?.balance).toBe(0);
    const luis = await enroll(db, desk, "Luis Gil");
    await sell(db, desk, sale(luis, plans.Inscripción, { payment: cash("exact") }), TODAY, { enter: true });
    expect((await visitsOn(db.sql, TODAY)).map((v) => [v.name, v.state])).toEqual([["Luis Gil", "active"]]);
  });

  it("leaves nothing half done when something is refused", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await expect(sell(db, desk, sale(ana, plans.Mensualidad, { payment: cash(9_500_000) }), TODAY)).rejects.toThrow("Eso deja RD$94,050 en su fondo.");
    expect(await membershipsOf(db.sql, ana)).toEqual([]);
    await sell(db, desk, sale(ana, plans.Mensualidad, { payment: cash(9_500_000) }), TODAY, { sure: true });
    expect((await getMember(db.sql, ana, TODAY))?.balance).toBe(9_405_000);
  });

  it("lets only the owner change a price, and writes it down", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await expect(sell(db, desk, sale(ana, plans.Mensualidad, { priceCents: 80_000 }), TODAY)).rejects.toThrow("Solo el dueño");
    await sell(db, owner, sale(ana, plans.Mensualidad, { priceCents: 80_000 }), TODAY);
    expect((await recentActivity(db.sql))[0]).toMatchObject({ action: "Precio especial", detail: "Mensualidad: RD$800 en vez de RD$950", member: "Ana Pérez" });
  });

  it("keeps what was sold when the plan changes later", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, TODAY, ana, plans.Mensualidad);
    await savePlan(db, owner, plans.Mensualidad, { name: "Mensualidad 2027", priceCents: 120_000, unit: "month", count: 1, joining: false });
    expect((await membershipsOf(db.sql, ana))[0]).toMatchObject({ plan: "Mensualidad", priceCents: 95_000 });
    await setPlanActive(db, owner, plans.Mensualidad, false);
    await expect(sellOn(db, desk, TODAY, ana, plans.Mensualidad)).rejects.toThrow("ya no está a la venta");
    expect((await listPlans(db.sql, { active: true })).map((p) => p.name)).toEqual(["Inscripción", "Pase por día", "Quincenal"]);
  });

  it("knows which plan is the month, which the day, and refuses two with one name", async () => {
    const { db, desk, owner } = gym;
    const all = await listPlans(db.sql, { active: true });
    expect([monthPlan(all)?.name, dayPlan(all)?.name]).toEqual(["Mensualidad", "Pase por día"]);
    const same = { name: "mensualidad", priceCents: 1, unit: "month", count: 1, joining: false } as const;
    await expect(savePlan(db, owner, null, same)).rejects.toThrow("Ya hay un plan llamado mensualidad");
    await expect(savePlan(db, desk, null, { ...same, name: "Otro" })).rejects.toThrow("Solo el dueño");
  });

  it("refuses a start date that must be a typo", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await expect(sellOn(db, desk, TODAY, ana, plans.Mensualidad, { startsOn: "2062-12-29" })).rejects.toThrow("más de un año");
    expect(await sellOn(db, desk, TODAY, ana, plans.Mensualidad, { startsOn: "2027-01-04" })).toBe("2027-02-04");
    expect((await getMember(db.sql, ana, TODAY))?.standing).toMatchObject({ state: "upcoming", days: 6 });
  });

  it("moves an end date with a reason, and the next renewal follows it", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    const { membershipId } = await sell(db, desk, sale(ana, plans.Mensualidad), TODAY);
    await expect(moveEnd(db, desk, membershipId, "2027-02-05", "Viaje")).rejects.toThrow("Solo el dueño");
    await expect(moveEnd(db, owner, membershipId, "2026-12-01", "Viaje")).rejects.toThrow("No puede vencer antes de empezar");
    await expect(moveEnd(db, owner, membershipId, "2027-02-05", " ")).rejects.toThrow("Escribe el motivo");
    await moveEnd(db, owner, membershipId, "2027-02-05", "Estuvo de viaje");
    expect(await sellOn(db, desk, TODAY, ana, plans.Mensualidad)).toBe("2027-03-05");
    expect((await recentActivity(db.sql))[0].detail).toBe("Ahora vence el 5 feb 2027, antes el 29 ene 2027. Estuvo de viaje");
  });
});

describe("the till", () => {
  it("adds up by way of paying, by concept, by who charged, by day and by month", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, "2026-11-20", ana, plans.Inscripción, { payment: cash("exact") });
    await sellOn(db, desk, "2026-12-20", ana, plans.Mensualidad, { payment: { ...cash("exact"), method: "transfer", reference: "0231" } });
    for (const name of ["Luis Gil", "Rosa Núñez"]) await sellOn(db, owner, TODAY, await enroll(db, desk, name), plans["Pase por día"], { payment: cash("exact") });
    const month = await paymentsBetween(db.sql, "2026-12-01", "2026-12-31");
    expect(totals(month)).toEqual({ cash: 20_000, transfer: 95_000, card: 0, all: 115_000 });
    expect(parts(month, "concept")).toEqual([{ name: "Mensualidad", count: 1, cents: 95_000 }, { name: "Pase por día", count: 2, cents: 20_000 }]);
    expect(parts(month, "receivedBy")).toEqual([{ name: "Recepción", count: 1, cents: 95_000 }, { name: "Dueño", count: 2, cents: 20_000 }]);
    expect(daysOf(month)).toEqual([{ day: TODAY, count: 2, cents: 20_000 }, { day: "2026-12-20", count: 1, cents: 95_000 }]);
    expect((await monthlyTotals(db.sql, TODAY, 3)).map((m) => [m.month, m.cents])).toEqual([["2026-10-01", 0], ["2026-11-01", 110_000], ["2026-12-01", 115_000]]);
  });
});

describe("clients", () => {
  it("are found by name, phone or number, whatever the accents", async () => {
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

  it("are narrowed down by how they stand, by their money and by when they come", async () => {
    const { db, desk, plans } = gym;
    const add = async (name: string, day: string | null, plan = "Mensualidad", paid: number | "exact" | null = "exact", shift: "am" | "pm" | null = null) => {
      const id = await enroll(db, desk, name, { shift });
      if (day) await sellOn(db, desk, day, id, plans[plan], { payment: paid === null ? null : cash(paid) });
    };
    await add("Activa", "2026-12-20", "Mensualidad", 100_000, "am");
    await add("Pronto", "2026-12-02", "Mensualidad", "exact", "pm");
    await add("Hoy", "2026-11-29", "Mensualidad", null);
    await add("Vencida", "2026-11-10");
    await add("Diaria", "2026-12-28", "Pase por día", "exact", "am");
    await add("Nueva", null);
    const names = async (search: Parameters<typeof listMembers>[1]) => (await listMembers(db.sql, search, TODAY)).rows.map((m) => m.name);
    expect(await names({ filter: "all" })).toEqual(["Activa", "Diaria", "Hoy", "Nueva", "Pronto", "Vencida"]);
    expect(await names({ filter: "current" })).toEqual(["Activa", "Hoy", "Pronto"]);
    expect(await names({ filter: "soon" })).toEqual(["Hoy", "Pronto"]);
    expect(await names({ filter: "expired" })).toEqual(["Vencida"]);
    expect(await names({ filter: "daily" })).toEqual(["Diaria"]);
    expect(await names({ filter: "none" })).toEqual(["Nueva"]);
    expect(await names({ filter: "owing" })).toEqual(["Hoy"]);
    expect(await names({ filter: "ahead" })).toEqual(["Activa"]);
    expect(await names({ shift: "am" })).toEqual(["Activa", "Diaria"]);
    expect(await names({ shift: "am", filter: "daily" })).toEqual(["Diaria"]);
    const second = await listMembers(db.sql, { limit: 2, page: 2 }, TODAY);
    expect([second.total, second.rows.map((m) => m.name)]).toEqual([6, ["Hoy", "Nueva"]]);
  });

  it("may share a phone if asked, and changes to their data are recorded", async () => {
    const { db, desk } = gym;
    const ana = await enroll(db, desk, "Ana Pérez", { phone: "18095551234", whatsappOk: true });
    expect(await samePhone(db.sql, "18095551234", null)).toEqual({ id: ana, name: "Ana Pérez" });
    expect(await samePhone(db.sql, "18095551234", ana)).toBeNull();
    const input = { name: "Ana P. Gómez", phone: "18095551234", whatsappOk: false, shift: "pm", birthday: "1990-02-28", emergencyContact: null, notes: "Rodilla" } as const;
    await editMember(db, desk, ana, input);
    expect(await getMember(db.sql, ana, TODAY)).toMatchObject({ name: "Ana P. Gómez", whatsappOk: false, shift: "pm", birthday: "1990-02-28", notes: "Rodilla", imported: false });
    expect((await recentActivity(db.sql))[0]).toMatchObject({ staff: "Recepción", detail: "Nombre: Ana P. Gómez, antes Ana Pérez" });
  });

  it("give their phone at the desk only when there was none", async () => {
    const { db, desk } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await savePhone(db, ana, "18095551234", true);
    expect(await getMember(db.sql, ana, TODAY)).toMatchObject({ phone: "18095551234", whatsappOk: true });
    await expect(savePhone(db, ana, "18095559999", true)).rejects.toThrow("ya tiene un teléfono");
  });

  it("are archived without touching the books", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, TODAY, ana, plans.Mensualidad, { payment: cash("exact") });
    await archiveMember(db, owner, ana, true);
    expect((await listMembers(db.sql, {}, TODAY)).total).toBe(0);
    expect(totals(await paymentsBetween(db.sql, TODAY, TODAY)).all).toBe(95_000);
    await expect(sellOn(db, desk, TODAY, ana, plans.Mensualidad)).rejects.toThrow("archivado");
    await expect(checkIn(db, desk, ana, { force: true }, TODAY)).rejects.toThrow("no existe");
    await archiveMember(db, owner, ana, false);
    expect((await listMembers(db.sql, {}, TODAY)).total).toBe(1);
  });
});

describe("attendance", () => {
  it("lets in who is paid up, stops who is not, and notes an exception", async () => {
    const { db, desk, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, "2026-11-29", ana, plans.Mensualidad);
    const luis = await enroll(db, desk, "Luis Gil", { phone: "18095551234" });
    await sellOn(db, desk, "2026-11-10", luis, plans.Mensualidad, { payment: cash("exact") });

    expect(await checkIn(db, desk, ana, { force: false }, TODAY)).toMatchObject({ result: "in", name: "Ana Pérez", standing: { state: "today" }, balance: -95_000, hasPhone: false });
    expect((await checkIn(db, desk, ana, { force: false }, TODAY)).result).toBe("repeated");
    expect(await checkIn(db, desk, luis, { force: false }, TODAY)).toMatchObject({ result: "stopped", hasPhone: true });
    expect(await visitsOn(db.sql, TODAY)).toHaveLength(1);
    expect((await checkIn(db, desk, luis, { force: true }, TODAY)).result).toBe("in");
    const visits = await visitsOn(db.sql, TODAY);
    expect(visits.map((v) => [v.name, v.state])).toEqual([["Luis Gil", "expired"], ["Ana Pérez", "today"]]);
    await undoCheckIn(db, desk, visits[0].id, TODAY);
    expect(await visitDays(db.sql, luis, "2026-01-01")).toEqual([]);
    expect(await visitDays(db.sql, ana, "2026-01-01")).toEqual([TODAY]);
    await expect(undoCheckIn(db, desk, visits[1].id, addDays(TODAY, 1))).rejects.toThrow("Solo se puede quitar una entrada de hoy");
  });

  it("shows a month as a sheet: who came, which days, and how many times", async () => {
    const { db, desk } = gym;
    const ana = await enroll(db, desk, "Ana Pérez", { shift: "am" });
    const luis = await enroll(db, desk, "Luis Gil", { shift: "pm" });
    const came = (id: number, day: string) => db.sql`insert into check_ins (member_id, day, by_staff) values (${id}, ${day}, ${desk.id})`;
    for (const day of ["2026-12-14", "2026-12-01", "2026-12-14", "2026-11-30"]) await came(ana, day);
    for (const day of ["2026-12-31", "2027-01-01"]) await came(luis, day);
    expect((await visitsInMonth(db.sql, "2026-12-01")).map((m) => [m.name, m.days])).toEqual([["Ana Pérez", [1, 14, 14]], ["Luis Gil", [31]]]);
    expect((await visitsInMonth(db.sql, "2026-12-01", "pm")).map((m) => m.name)).toEqual(["Luis Gil"]);
    expect(await visitsInMonth(db.sql, "2026-02-01")).toEqual([]);
    expect([daysInMonth("2028-02-15").length, daysInMonth(TODAY).at(-1)]).toEqual([29, "2026-12-31"]);
  });
});

describe("reminders", () => {
  it("gathers who is due, soonest first, and remembers who was told", async () => {
    const { db, desk, plans } = gym;
    const add = async (name: string, day: string, plan = "Mensualidad") => {
      const id = await enroll(db, desk, name);
      await sellOn(db, desk, day, id, plans[plan]);
      return id;
    };
    await add("En 6 días", "2026-12-04");
    const mia = await add("Mañana", "2026-11-30");
    await add("Hoy", "2026-11-29");
    await add("Ayer", "2026-11-28");
    await add("Hace un mes", "2026-10-31");
    await add("Hace mucho", "2026-08-01");
    await add("Falta mucho", "2026-12-28");
    await add("Paga por día", "2026-12-28", "Pase por día");
    const due = await dueMembers(db.sql, TODAY);
    expect([due.today, due.ahead, due.behind].map((g) => g.map((m) => m.name))).toEqual([["Hoy"], ["Mañana", "En 6 días"], ["Ayer", "Hace un mes"]]);

    const [next] = due.ahead;
    const body = compose(await templates(db.sql), "soon", next);
    expect(body).toBe("Hola, Mañana. Tu mensualidad en DIPE vence el 30 dic 2026 (mañana). Puedes renovarla en recepción o responder a este mensaje.");
    await logMessage(db, desk, mia, "soon", body);
    expect((await dueMembers(db.sql, TODAY)).ahead[0].reminded).toBeInstanceOf(Date);
    expect(await messagesOf(db.sql, mia)).toMatchObject([{ kind: "soon", by: "Recepción" }]);
  });

  it("are written by the owner, and only with blanks that exist", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, TODAY, ana, plans.Mensualidad, { payment: cash(50_000) });
    const client = (await getMember(db.sql, ana, TODAY))!;
    await expect(saveTemplate(db, desk, "soon", "Hola, {nombre}, renueva.")).rejects.toThrow("Solo el dueño");
    await expect(saveTemplate(db, owner, "soon", "Hola, {nombre}, vence {feca}.")).rejects.toThrow("{feca} no es un dato");
    await saveTemplate(db, owner, "soon", "Epa, {nombre}, renueva antes del {fecha}.");
    expect(compose(await templates(db.sql), "soon", client)).toBe("Epa, Ana, renueva antes del 29 ene 2027.");
    expect((await templates(db.sql)).today).toContain("vence hoy");
    expect(compose(await templates(db.sql), "receipt", client, { monto: "RD$500", plan: "Mensualidad" })).toBe(
      "Hola, Ana. Recibimos tu pago de RD$500: Mensualidad. Estás al día hasta el 29 ene 2027. Gracias por entrenar en DIPE. Te queda por pagar RD$450.",
    );
    expect(compose(await templates(db.sql), "deposit", { ...client, balance: 16_000 }, { monto: "RD$160" })).toBe("Hola, Ana. Recibimos RD$160. Tu cuenta en DIPE: RD$160 a favor.");
    await saveTemplate(db, owner, "today", "Hoy es el día, {nombre}.");
    await saveTemplate(db, owner, "soon", DEFAULT_TEMPLATES.soon);
    expect(await db.sql`select value from settings`).toEqual([{ value: { today: "Hoy es el día, {nombre}." } }]);
  });
});

