import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { balanceOf, movementsOf, receive, take, undoMovement, usualConcepts } from "@/server/gym/account";
import { visitsOn } from "@/server/gym/check-ins";
import { recentActivity } from "@/server/gym/log";
import { getMember } from "@/server/gym/members";
import { sell, sellDay, undoDay } from "@/server/gym/memberships";
import { dueMembers } from "@/server/gym/messages";
import { paymentsBetween, totals } from "@/server/gym/payments";
import { setPlanActive } from "@/server/gym/plans";
import { cash, enroll, openGym, sale, sellOn, TODAY } from "./support/gym";

let gym: Awaited<ReturnType<typeof openGym>>;
let ana: number;
beforeEach(async () => {
  gym = await openGym();
  ana = await enroll(gym.db, gym.desk, "Ana Pérez");
});

const day = (memberId: number, owe = false) => ({ requestId: randomUUID(), memberId, owe });
const money = (amountCents: number) => ({ requestId: randomUUID(), memberId: ana, amountCents, method: "cash" as const, reference: null });
const item = (concept: string, amountCents: number) => ({ requestId: randomUUID(), memberId: ana, concept, amountCents });
const standing = async (today = TODAY) => (await getMember(gym.db.sql, ana, today))!.standing.state;
/** How much the client has in their account. */
const left = () => balanceOf(gym.db.sql, ana);

describe("a client's account", () => {
  it("keeps what they leave in advance, and takes days and water out of it", async () => {
    const { db, desk } = gym;
    await receive(db, desk, money(50_000), TODAY);
    expect((await sellDay(db, desk, day(ana), TODAY)).paidCents).toBe(0);
    expect(await take(db, desk, item("Agua", 2_500), TODAY)).toBe(37_500);
    await sellDay(db, desk, day(ana), addDays(TODAY, 1));
    expect(await left()).toBe(27_500);
    // Only what was handed over reaches the till.
    expect(totals(await paymentsBetween(db.sql, TODAY, "2026-12-31")).all).toBe(50_000);
    expect((await movementsOf(db.sql, ana)).map((m) => [m.concept, m.chargedCents, m.paid?.amountCents ?? null, m.balance])).toEqual([
      ["Pase por día", 10_000, null, 27_500],
      ["Agua", 2_500, null, 37_500],
      ["Pase por día", 10_000, null, 40_000],
      ["Dinero recibido", 0, 50_000, 50_000],
    ]);
  });

  it("asks only for what is missing, and collects what was owed", async () => {
    const { db, desk, plans } = gym;
    await receive(db, desk, money(20_000), TODAY);
    await sell(db, desk, sale(ana, plans.Mensualidad, { payment: cash("exact") }), TODAY);
    expect((await paymentsBetween(db.sql, TODAY, TODAY)).map((p) => p.amountCents)).toEqual([75_000, 20_000]);
    expect(await left()).toBe(0);
    await sell(db, desk, sale(ana, plans.Mensualidad), TODAY);
    expect(await left()).toBe(-95_000);
    await sell(db, desk, sale(ana, plans.Mensualidad, { payment: cash("exact") }), TODAY);
    expect((await paymentsBetween(db.sql, TODAY, TODAY))[0].amountCents).toBe(190_000);
    expect(await left()).toBe(0);
  });

  it("holds the change of whoever hands over more", async () => {
    const { db, desk, plans } = gym;
    await sell(db, desk, sale(ana, plans.Mensualidad, { payment: cash(100_000) }), TODAY);
    expect(await left()).toBe(5_000);
    expect((await movementsOf(db.sql, ana))[0]).toMatchObject({ kind: "sale", chargedCents: 95_000, paid: { amountCents: 100_000 }, balance: 5_000 });
  });

  it("counts everything once, however many times it is sent", async () => {
    const { db, desk } = gym;
    const deposit = money(50_000);
    const both = await Promise.all([receive(db, desk, deposit, TODAY), receive(db, desk, deposit, TODAY)]);
    expect(both[0]).toEqual(both[1]);
    const water = item("Agua", 2_500);
    await Promise.all([take(db, desk, water, TODAY), take(db, desk, water, TODAY)]);
    expect(await left()).toBe(47_500);
  });

  it("suggests what people usually take, at its last price", async () => {
    const { db, desk, owner } = gym;
    await take(db, desk, item("Agua", 2_000), TODAY);
    await take(db, desk, item("Proteína", 15_000), TODAY);
    await take(db, desk, item("agua", 2_500), TODAY);
    await take(db, desk, item("Error", 1), TODAY);
    const [{ id }] = await movementsOf(db.sql, ana);
    await undoMovement(db, owner, { kind: "adjustment", id }, false, "Se tecleó mal");
    expect(await usualConcepts(db.sql)).toEqual([{ concept: "Agua", cents: 2_500 }, { concept: "Proteína", cents: 15_000 }]);
    await expect(take(db, desk, item(" ", 100), TODAY)).rejects.toThrow("Escribe qué se llevó");
  });
});

describe("a day at the desk", () => {
  it("charges and marks the entry at once, and only once", async () => {
    const { db, desk } = gym;
    const one = day(ana);
    const [first, second] = await Promise.all([sellDay(db, desk, one, TODAY), sellDay(db, desk, one, TODAY)]);
    expect(first).toMatchObject({ paidCents: 10_000, entry: { result: "in", standing: { state: "paid" }, balance: 0 } });
    expect(second.membershipId).toBe(first.membershipId);
    expect(totals(await paymentsBetween(db.sql, TODAY, TODAY)).cash).toBe(10_000);
    expect((await visitsOn(db.sql, TODAY)).map((v) => v.state)).toEqual(["paid"]);
    expect([await standing(), await standing(addDays(TODAY, 1))]).toEqual(["paid", "daily"]);
  });

  it("uses a fund that does not reach, and leaves old debts for their own moment", async () => {
    const { db, desk } = gym;
    await receive(db, desk, money(4_000), TODAY);
    expect((await sellDay(db, desk, day(ana), TODAY)).paidCents).toBe(6_000);
    expect((await sellDay(db, desk, day(ana, true), addDays(TODAY, 1))).paidCents).toBe(0);
    expect(await left()).toBe(-10_000);
    expect((await sellDay(db, desk, day(ana), addDays(TODAY, 2))).paidCents).toBe(10_000);
    expect(await left()).toBe(-10_000);
  });

  it("can be taken back at once by whoever charged it, and not later or by someone else", async () => {
    const { db, desk, owner } = gym;
    const { membershipId } = await sellDay(db, desk, day(ana), TODAY);
    await expect(undoDay(db, owner, membershipId, TODAY)).rejects.toThrow("Ya no se puede deshacer");
    await undoDay(db, desk, membershipId, TODAY);
    expect([await left(), await standing(), (await visitsOn(db.sql, TODAY)).length, totals(await paymentsBetween(db.sql, TODAY, TODAY)).all]).toEqual([0, "daily", 0, 0]);
    await expect(undoDay(db, desk, membershipId, TODAY)).rejects.toThrow("Ya no se puede deshacer");
    const later = await sellDay(db, desk, day(ana), TODAY);
    await db.sql`update memberships set created_at = now() - interval '16 minutes' where id = ${later.membershipId}`;
    await expect(undoDay(db, desk, later.membershipId, TODAY)).rejects.toThrow("El dueño puede anularlo");
  });

  it("turns a month client into a day client only once the month is long gone", async () => {
    const { db, desk, plans } = gym;
    await sellOn(db, desk, "2026-11-10", ana, plans.Mensualidad, { payment: cash("exact") });
    await sellDay(db, desk, day(ana), "2026-12-15");
    expect(await standing("2026-12-16")).toBe("expired");
    expect((await dueMembers(db.sql, "2026-12-16")).behind).toHaveLength(1);
    await sellDay(db, desk, day(ana), "2027-01-20");
    expect(await standing("2027-01-21")).toBe("daily");
    expect((await dueMembers(db.sql, "2027-01-21", { behind: 60 })).behind).toEqual([]);
    await sellOn(db, desk, "2027-01-21", ana, plans.Mensualidad);
    expect(await standing("2027-01-22")).toBe("active");
    expect(await standing("2027-02-22")).toBe("expired");
  });

  it("says so when the gym sells no days", async () => {
    const { db, desk, owner, plans } = gym;
    await setPlanActive(db, owner, plans["Pase por día"], false);
    await expect(sellDay(db, desk, day(ana), TODAY)).rejects.toThrow("No hay un pase por día a la venta");
    expect(await visitsOn(db.sql, TODAY)).toEqual([]);
  });
});

describe("undoing", () => {
  it("belongs to the owner, needs a reason, happens once and stays on record", async () => {
    const { db, desk, owner, plans } = gym;
    const { membershipId } = await sell(db, desk, sale(ana, plans.Mensualidad, { payment: cash("exact") }), TODAY);
    const mistake = { kind: "sale" as const, id: membershipId };
    await expect(undoMovement(db, desk, mistake, true, "Error")).rejects.toThrow("Solo el dueño");
    await expect(undoMovement(db, owner, mistake, true, " ")).rejects.toThrow("Escribe el motivo");
    await undoMovement(db, owner, mistake, true, "Era de otra persona");
    await expect(undoMovement(db, owner, mistake, true, "Otra vez")).rejects.toThrow("ya estaba anulado");
    const [payment] = await paymentsBetween(db.sql, TODAY, TODAY);
    expect(payment.voided).toEqual({ by: "Dueño", reason: "Era de otra persona" });
    expect([await standing(), await left(), totals([payment]).all]).toEqual(["none", 0, 0]);
    expect((await movementsOf(db.sql, ana))[0]).toMatchObject({ voided: { by: "Dueño" }, paid: { voided: true }, balance: 0 });
    expect((await recentActivity(db.sql))[0]).toMatchObject({ action: "Venta anulada", detail: "Mensualidad, se devolvieron RD$950. Era de otra persona" });
  });

  it("can leave the money of a sale in the client's fund", async () => {
    const { db, desk, owner, plans } = gym;
    const { membershipId } = await sell(db, desk, sale(ana, plans.Mensualidad, { payment: cash("exact") }), TODAY);
    await undoMovement(db, owner, { kind: "sale", id: membershipId }, false, "Prefiere pagar por día");
    expect([await standing(), await left(), totals(await paymentsBetween(db.sql, TODAY, TODAY)).all]).toEqual(["none", 95_000, 95_000]);
    expect((await sellDay(db, desk, day(ana), TODAY)).paidCents).toBe(0);
  });

  it("takes back money or an item on its own, and the balance follows", async () => {
    const { db, desk, owner } = gym;
    const { paymentId } = await receive(db, desk, money(50_000), TODAY);
    await take(db, desk, item("Agua", 2_500), TODAY);
    const [{ id }] = await movementsOf(db.sql, ana);
    await undoMovement(db, owner, { kind: "adjustment", id }, false, "No se la llevó");
    expect(await left()).toBe(50_000);
    await undoMovement(db, owner, { kind: "payment", id: paymentId }, true, "Billete devuelto");
    expect(await left()).toBe(0);
    expect((await movementsOf(db.sql, ana)).every((m) => m.voided && m.balance === 0)).toBe(true);
  });

  it("is the only way: payments cannot be edited or deleted, not even from the database", async () => {
    const { db, desk } = gym;
    await receive(db, desk, money(50_000), TODAY);
    await expect(db.sql`update payments set amount_cents = 1`).rejects.toThrow("cannot be changed");
    await expect(db.sql`delete from payments`).rejects.toThrow("cannot be deleted");
  });
});
