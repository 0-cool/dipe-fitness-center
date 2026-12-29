import { beforeEach, describe, expect, it } from "vitest";
import { cells, checkList, importList, toDay } from "@/server/gym/import";
import { getMember, listMembers } from "@/server/gym/members";
import { membershipsOf } from "@/server/gym/memberships";
import { listPlans, type Plan } from "@/server/gym/plans";
import { enroll, openGym, sellOn, TODAY } from "./support/gym";

let gym: Awaited<ReturnType<typeof openGym>>;
let plans: Plan[];
beforeEach(async () => {
  gym = await openGym();
  plans = await listPlans(gym.db.sql, { active: true });
});

describe("reading a list", () => {
  it("takes it from Excel or from a CSV file", () => {
    expect(cells("Ana\t809\nLuis\t829")).toEqual([["Ana", "809"], ["Luis", "829"]]);
    expect(cells('"Pérez, Ana",809\r\n"Dijo ""hola""",829')).toEqual([["Pérez, Ana", "809"], ['Dijo "hola"', "829"]]);
    expect(cells("Ana;809")).toEqual([["Ana", "809"]]);
  });

  it("understands dates as people write them here", () => {
    for (const text of ["15/01/2027", "15/1/27", "15-01-2027", "15.1.2027", "2027-01-15", "15-ene-27", "15 ene. 2027", "15 de enero de 2027"]) expect(toDay(text), text).toBe("2027-01-15");
    expect(toDay("5/1/2027")).toBe("2027-01-05");
    expect(toDay("5/1/2027", true)).toBe("2027-05-01");
    expect(toDay("30 sept 2026")).toBe("2026-09-30");
    for (const text of ["31/02/2027", "enero", "15/2027", "15 brumario 2027", "46037"]) expect(toDay(text), text).toBeNull();
  });
});

describe("importing", () => {
  it("shows what is ready and what needs fixing, and saves nothing yet", async () => {
    const { db, desk, plans: ids } = gym;
    await enroll(db, desk, "Rosa Núñez", { phone: "18095550103" });
    const list = ["Ana Pérez\t809-555-0101\t15/01/2027\tMensual", "Luis Gil\t\t20/12/2026\t", "rosa nuñez\t8095550103\t1/1/2027\t", "Carlos\t123\t\t", "Paola\t\t31/02/2027\t", "Omar\t\t1/2/2027\tVIP", "Ana Pérez\t8095550101\t\t", "\t809 555 0109\t\t", "Solo Nombre"].join("\n");
    const check = await checkList(db.sql, list, plans, ids.Quincenal, TODAY);
    expect(check.ready.map((r) => [r.name, r.phone, r.until, r.plan?.name ?? null])).toEqual([
      ["Ana Pérez", "18095550101", "2027-01-15", "Mensual"],
      ["Luis Gil", null, "2026-12-20", "Quincenal"],
      ["Solo Nombre", null, null, null],
    ]);
    expect(check.already).toBe(1);
    expect(check.problems.map((p) => [p.line, p.why])).toEqual([
      [4, "No se entiende el teléfono «123»."],
      [5, "No se entiende la fecha «31/02/2027»."],
      [6, "No hay un plan llamado «VIP»."],
      [7, "Está repetido en la lista."],
      [8, "Falta el nombre."],
    ]);
    expect((await listMembers(db.sql, {}, TODAY)).total).toBe(1);
  });

  it("finds the columns by their headings, and the month first when the dates say so", async () => {
    const list = "Vencimiento,Celular,Apellidos,Nombre\n1/15/2027,8095550101,Pérez,Ana\n2/3/2027,8095550102,Gil,Luis";
    const { ready } = await checkList(gym.db.sql, list, plans, gym.plans.Mensual, TODAY);
    expect(ready.map((r) => [r.name, r.until])).toEqual([["Ana Pérez", "2027-01-15"], ["Luis Gil", "2027-02-03"]]);
  });

  it("brings everyone in once, with their dates and no debt, and renewals follow on", async () => {
    const { db, owner, desk, plans: ids } = gym;
    const list = "Ana Pérez\t809-555-0101\t31/01/2027\tMensual\nLuis Gil\t829-555-0102\t20/12/2026\tMensual\nSin Plan";
    await expect(importList(db, desk, list, plans, ids.Mensual, true, TODAY)).rejects.toThrow("Solo el dueño");
    const runs = await Promise.all([1, 2].map(() => importList(db, owner, list, plans, ids.Mensual, true, TODAY)));
    expect(runs.sort()).toEqual([0, 3]);
    const { rows } = await listMembers(db.sql, {}, TODAY);
    expect(rows.map((m) => [m.name, m.standing.state, m.standing.until, m.owed, m.whatsappOk])).toEqual([
      ["Ana Pérez", "active", "2027-01-31", 0, true],
      ["Luis Gil", "expired", "2026-12-20", 0, true],
      ["Sin Plan", "none", null, 0, false],
    ]);
    expect(await membershipsOf(db.sql, rows[0].id)).toMatchObject([{ imported: true, startsOn: TODAY, priceCents: 0 }]);
    expect(await sellOn(db, desk, TODAY, rows[0].id, ids.Mensual)).toBe("2027-02-28");
    // The next number carries on from the last one imported.
    expect(await enroll(db, desk, "Nueva Persona")).toBe(rows.reduce((most, m) => Math.max(most, m.id), 0) + 1);
    expect((await getMember(db.sql, rows[1].id, TODAY))?.plan).toBe("Mensual");
  });
});
