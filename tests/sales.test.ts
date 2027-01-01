import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { balanceOf, movementsOf, receive, undoMovement } from "@/server/gym/account";
import { lastImport } from "@/server/gym/import";
import { recentActivity } from "@/server/gym/log";
import { numbersToday } from "@/server/gym/numbers";
import { ARTICLES, daysOf, monthlyTotals, parts, paymentsBetween, totals } from "@/server/gym/payments";
import { listProducts, saveProduct, setProductActive } from "@/server/gym/products";
import { articlesBetween, salesBetween, sellItems, undoSale, voidSale, writtenBefore, type Ticket } from "@/server/gym/sales";
import { cash, enroll, openGym, sellOn, takeOnAccount, ticket, TODAY, written } from "./support/gym";

let gym: Awaited<ReturnType<typeof openGym>>;
let water: number;
let monster: number;
beforeEach(async () => {
  gym = await openGym();
  const { db, owner } = gym;
  await saveProduct(db, owner, null, { name: "Monster", priceCents: 15_000 });
  await saveProduct(db, owner, null, { name: "Agua", priceCents: 2_500 });
  [water, monster] = (await listProducts(db.sql, { active: true })).map((product) => product.id);
});

const waters = (quantity = 1) => ({ productId: water, priceCents: 2_500, quantity });
const today = () => salesBetween(gym.db.sql, gym.desk, TODAY, TODAY);
const till = async () => totals(await paymentsBetween(gym.db.sql, TODAY, TODAY));
const sell = (lines: Ticket["lines"], to?: Ticket["to"], day = TODAY) => sellItems(gym.db, gym.desk, ticket(lines, to), day);

describe("products", () => {
  it("are made and priced by the owner alone, one of each name, and the changes are written down", async () => {
    const { db, desk, owner } = gym;
    await expect(saveProduct(db, desk, null, { name: "Gatorade", priceCents: 7_500 })).rejects.toThrow("Solo el dueño");
    await expect(saveProduct(db, owner, null, { name: "agua", priceCents: 3_000 })).rejects.toThrow("Ya hay un producto llamado agua");
    await expect(setProductActive(db, desk, water, false)).rejects.toThrow("Solo el dueño");
    await saveProduct(db, owner, water, { name: "Agua", priceCents: 3_000 });
    expect((await recentActivity(db.sql))[0]).toMatchObject({ action: "Producto cambiado", detail: "Ahora Agua, RD$30. Antes Agua, RD$25" });
    expect((await listProducts(db.sql, { active: true })).map((p) => [p.name, p.priceCents])).toEqual([["Agua", 3_000], ["Monster", 15_000]]);
  });

  it("leave the counter when they are retired, and can come back unless another took the name", async () => {
    const { db, owner } = gym;
    await setProductActive(db, owner, water, false);
    await expect(sell([waters()])).rejects.toThrow("ya no está a la venta");
    expect((await listProducts(db.sql, { active: false })).map((p) => [p.name, p.active])).toEqual([["Monster", true], ["Agua", false]]);
    await saveProduct(db, owner, null, { name: "Agua", priceCents: 2_000 });
    await expect(setProductActive(db, owner, water, true)).rejects.toThrow("Ya hay otro producto a la venta con ese nombre");
  });
});

describe("selling at the counter", () => {
  it("takes products at their price and clothes at whatever they cost that day, all in one sale", async () => {
    const sold = await sell([waters(2), { productId: monster, priceCents: 15_000, quantity: 1 }, written("licra  deportiva roja", 41_000)], "transfer");
    expect(sold).toMatchObject({ concept: "Agua x2, Monster, Licra deportiva roja", totalCents: 61_000, method: "transfer", member: null });
    expect(await today()).toMatchObject([{ concept: sold.concept, totalCents: 61_000, memberId: null, soldBy: "Recepción", fresh: true, voided: null }]);
    await sell([written("LICRA DEPORTIVA", 32_500)]);
    // Clothes are never kept as products.
    expect((await listProducts(gym.db.sql, { active: false })).map((p) => p.name)).toEqual(["Agua", "Monster"]);
    expect(await writtenBefore(gym.db.sql)).toEqual(["Licra deportiva", "Licra deportiva roja"]);
  });

  it("sells once when it is sent twice, even at the same time", async () => {
    const { db, desk } = gym;
    const one = ticket([waters(3)]);
    const sold = await Promise.all([sellItems(db, desk, one, TODAY), sellItems(db, desk, one, TODAY), sellItems(db, desk, one, TODAY)]);
    expect(new Set(sold.map((s) => s.id)).size).toBe(1);
    expect(await till()).toMatchObject({ cash: 7_500, all: 7_500 });
    // Sent again after the price went up, it is still the sale that was made.
    await saveProduct(db, gym.owner, water, { name: "Agua", priceCents: 3_000 });
    expect(await sellItems(db, desk, one, TODAY)).toEqual(sold[0]);
    // And it is told as it was, not as it is asked for now.
    const ana = await enroll(db, desk, "Ana Pérez");
    expect(await sellItems(db, desk, { ...one, to: { memberId: ana } }, TODAY)).toEqual(sold[0]);
    expect(await balanceOf(db.sql, ana)).toBe(0);
  });

  it("does not charge a price the desk has not seen", async () => {
    await saveProduct(gym.db, gym.owner, water, { name: "Agua", priceCents: 3_000 });
    await expect(sell([waters()])).rejects.toThrow("Agua ahora cuesta RD$30. Revisa el total y cobra otra vez.");
    expect(await today()).toEqual([]);
  });

  it("refuses what cannot be right, and saves none of it", async () => {
    await expect(sell([])).rejects.toThrow("Elige qué se vendió");
    await expect(sell([waters(), written(" ", 100)])).rejects.toThrow("Escribe qué se vendió");
    await expect(sell([waters(), written("Licra", 0)])).rejects.toThrow("Revisa el precio de Licra");
    for (const quantity of [0, -1, 1.5, 100]) await expect(sell([waters(quantity)])).rejects.toThrow("van de 1 a 99");
    await expect(sell([written("Licra", 100_000_000, 2)])).rejects.toThrow("Son RD$2,000,000. Revisa las cantidades");
    await expect(sell(Array.from({ length: 21 }, () => waters()))).rejects.toThrow("hasta 20 cada vez");
    await expect(sell([waters()], { memberId: 9_999 })).rejects.toThrow("Ese cliente no existe");
    expect(await today()).toEqual([]);
    expect(await gym.db.sql`select * from sale_items`).toEqual([]);
  });
});

describe("the till with sales in it", () => {
  it("adds them to the day, the month and whoever sold them, as one concept", async () => {
    const { db, desk, owner, plans } = gym;
    const ana = await enroll(db, desk, "Ana Pérez");
    await sellOn(db, desk, "2026-11-20", ana, plans.Mensualidad, { payment: cash("exact") });
    await sell([waters(2)], "cash", "2026-12-20");
    await sellOn(db, owner, TODAY, ana, plans["Pase por día"], { payment: cash("exact") });
    await sell([waters()], "card");
    await sellItems(db, owner, ticket([written("Top deportivo", 60_000)]), TODAY);
    const month = await paymentsBetween(db.sql, "2026-12-01", "2026-12-31");
    expect(month.map((p) => [p.kind, p.member, p.concept, p.amountCents])).toEqual([
      ["sale", null, "Top deportivo", 60_000],
      ["sale", null, "Agua", 2_500],
      ["payment", "Ana Pérez", "Pase por día", 10_000],
      ["sale", null, "Agua x2", 5_000],
    ]);
    expect(totals(month)).toEqual({ cash: 75_000, transfer: 0, card: 2_500, all: 77_500 });
    expect(parts(month, "concept")).toEqual([{ name: ARTICLES, count: 3, cents: 67_500 }, { name: "Pase por día", count: 1, cents: 10_000 }]);
    expect(parts(month, "receivedBy")).toEqual([{ name: "Dueño", count: 2, cents: 70_000 }, { name: "Recepción", count: 2, cents: 7_500 }]);
    expect(daysOf(month)).toEqual([{ day: TODAY, count: 3, cents: 72_500 }, { day: "2026-12-20", count: 1, cents: 5_000 }]);
    expect((await monthlyTotals(db.sql, TODAY, 2)).map((m) => m.cents)).toEqual([95_000, 77_500]);
    expect((await numbersToday(db.sql, TODAY)).takenCents).toBe(72_500);
  });

  it("says how much of each thing was sold, whatever it was called or cost at the time", async () => {
    const { db, owner } = gym;
    await sell([waters(2)], "cash", "2026-12-01");
    await saveProduct(db, owner, water, { name: "Agua fría", priceCents: 3_000 });
    await sell([{ productId: water, priceCents: 3_000, quantity: 1 }, written("Proteina", 32_500)]);
    await sell([written("Proteína", 41_000), written("agua fria", 2_000)]);
    const { id } = await sell([{ productId: monster, priceCents: 15_000, quantity: 5 }]);
    await voidSale(db, owner, id, "Era otra cosa");
    await sell([{ productId: monster, priceCents: 15_000, quantity: 1 }], "cash", "2027-01-01");
    expect(await articlesBetween(db.sql, "2026-12-01", "2026-12-31")).toEqual([
      { name: "Proteína", product: false, units: 2, cents: 73_500 },
      { name: "Agua fría", product: true, units: 4, cents: 10_000 },
    ]);
    // Water has its own button by now, so there is no need to suggest writing it.
    await saveProduct(db, owner, null, { name: "Agua fria", priceCents: 2_000 });
    expect(await writtenBefore(db.sql)).toEqual(["Proteína", "Proteina"]);
    expect(await articlesBetween(db.sql, "2026-02-01", "2026-02-28")).toEqual([]);
  });
});

describe("on a client's account", () => {
  let ana: number;
  beforeEach(async () => void (ana = await enroll(gym.db, gym.desk, "Ana Pérez")));
  const left = () => balanceOf(gym.db.sql, ana);

  it("comes out of their fund, or is left owed, and never reaches the till", async () => {
    const { db, desk } = gym;
    await receive(db, desk, { requestId: randomUUID(), memberId: ana, amountCents: 4_000, method: "cash", reference: null }, TODAY);
    expect((await sell([waters()], { memberId: ana })).member).toEqual({ name: "Ana Pérez", balance: 1_500 });
    expect((await sell([waters(2)], { memberId: ana })).member?.balance).toBe(-3_500);
    expect(await till()).toMatchObject({ all: 4_000 });
    expect((await movementsOf(db.sql, ana)).map((m) => [m.concept, m.chargedCents, m.balance])).toEqual([["Agua x2", 5_000, -3_500], ["Agua", 2_500, 1_500], ["Dinero recibido", 0, 4_000]]);
    expect(await today()).toMatchObject([{ member: "Ana Pérez", memberId: ana, method: null }, { member: "Ana Pérez" }]);
    expect(await articlesBetween(db.sql, TODAY, TODAY)).toEqual([{ name: "Agua", product: true, units: 3, cents: 7_500 }]);
  });

  it("is undone whole from either side", async () => {
    const { db, desk, owner } = gym;
    const first = await sell([waters()], { memberId: ana });
    await voidSale(db, owner, first.id, "No se la llevó");
    await takeOnAccount(db, desk, ana, "Proteína", 15_000);
    const [movement] = await movementsOf(db.sql, ana);
    await undoMovement(db, owner, movement, false, "La pagó otro");
    expect(await left()).toBe(0);
    expect((await today()).map((s) => s.voided)).toEqual([{ by: "Dueño", reason: "La pagó otro" }, { by: "Dueño", reason: "No se la llevó" }]);
    expect((await movementsOf(db.sql, ana)).every((m) => m.voided)).toBe(true);
    await expect(voidSale(db, owner, first.id, "Otra vez")).rejects.toThrow("ya estaba anulada");
    expect((await recentActivity(db.sql))[0]).toMatchObject({ action: "Consumo anulado", member: "Ana Pérez", detail: "Proteína. La pagó otro" });
  });

  it("makes someone brought from the old list a client with a life of their own", async () => {
    const { db, desk, owner } = gym;
    await db.sql`insert into imports (file_name, members, visits, by_staff) values ('lista.xlsx', 1, 0, ${owner.id})`;
    await db.sql`update members set import_id = 1 where id = ${ana}`;
    expect((await lastImport(db.sql))?.untouched).toBe(1);
    await takeOnAccount(db, desk, ana, "Agua", 2_500);
    expect((await lastImport(db.sql))?.untouched).toBe(0);
  });
});

describe("taking a sale back", () => {
  it("is for whoever made it, and only for a while", async () => {
    const { db, desk, owner } = gym;
    const { id } = await sell([waters()]);
    await expect(undoSale(db, owner, id)).rejects.toThrow("Ya no se puede deshacer");
    await undoSale(db, desk, id);
    expect(await till()).toMatchObject({ all: 0 });
    await expect(undoSale(db, desk, id)).rejects.toThrow("Ya no se puede deshacer");
    expect((await recentActivity(db.sql))[0]).toMatchObject({ staff: "Recepción", action: "Venta anulada", detail: "Agua, RD$25. Deshecho al momento" });
    await db.sql`insert into sales (request_id, concept, total_cents, method, day, sold_by, sold_at) values (gen_random_uuid(), 'Agua', 2500, 'cash', ${TODAY}, ${desk.id}, now() - interval '16 minutes')`;
    const [old] = await today();
    expect(old.fresh).toBe(false);
    await expect(undoSale(db, desk, old.id)).rejects.toThrow("El dueño puede anularla en Ventas");
  });

  it("belongs to the owner after that, with a reason", async () => {
    const { db, desk, owner } = gym;
    const { id } = await sell([waters()], "card");
    await expect(voidSale(db, desk, id, "Error")).rejects.toThrow("Solo el dueño");
    await expect(voidSale(db, owner, id, " ")).rejects.toThrow("Escribe el motivo");
    await voidSale(db, owner, id, "Era transferencia");
    expect((await today())[0].voided).toEqual({ by: "Dueño", reason: "Era transferencia" });
    expect((await paymentsBetween(db.sql, TODAY, TODAY))[0]).toMatchObject({ kind: "sale", voided: { by: "Dueño" } });
  });

  it("is the only way: not even the database lets a sale be edited or deleted", async () => {
    const { db } = gym;
    await sell([waters()]);
    for (const attempt of [
      () => db.sql`update sales set total_cents = 1`,
      () => db.sql`update sales set method = 'card'`,
      () => db.sql`delete from sales`,
      () => db.sql`update sale_items set price_cents = 1`,
      () => db.sql`delete from sale_items`,
    ])
      await expect(attempt()).rejects.toThrow("Sales cannot be changed or deleted");
    expect(await till()).toMatchObject({ cash: 2_500 });
  });
});
