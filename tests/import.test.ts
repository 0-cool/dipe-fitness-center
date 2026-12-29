import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { movementsOf } from "@/server/gym/account";
import { checkIn, visitsInMonth } from "@/server/gym/check-ins";
import { checkRows, importRows, lastImport, openFile, undoImport } from "@/server/gym/import";
import { recentActivity } from "@/server/gym/log";
import { archiveMember, getMember, listMembers, savePhone } from "@/server/gym/members";
import { membershipsOf } from "@/server/gym/memberships";
import { dueMembers } from "@/server/gym/messages";
import { listPlans, type Plan } from "@/server/gym/plans";
import { cells, readAccount, readRows, toDay, type Cell } from "@/server/gym/sheet";
import { enroll, openGym, sellOn, TODAY } from "./support/gym";

let gym: Awaited<ReturnType<typeof openGym>>;
let plans: Plan[];
beforeEach(async () => {
  gym = await openGym();
  plans = await listPlans(gym.db.sql, { active: true });
});

/** Invented people, in a workbook laid out like the one the gym used before. */
async function gymSheet(): Promise<Cell[][]> {
  const file = await readFile(new URL("./support/lista.xlsx", import.meta.url));
  return openFile("Lista.xlsx", new Uint8Array(file).buffer);
}

const check = (rows: Cell[][], usual: number | null = null) => checkRows(gym.db.sql, rows, plans, usual, TODAY);
const bringIn = (rows: Cell[][], more: { whatsappOk?: boolean; staff?: "owner" | "desk" } = {}) =>
  importRows(gym.db, gym[more.staff ?? "owner"], rows, plans, { fileName: "Lista.xlsx", usualPlanId: null, whatsappOk: more.whatsappOk ?? false }, TODAY);

describe("reading a list", () => {
  it("takes it from Excel or from a CSV file", async () => {
    expect(cells("Ana\t809\nLuis\t829")).toEqual([["Ana", "809"], ["Luis", "829"]]);
    expect(cells('"Pérez, Ana",809\r\n"Dijo ""hola""",829')).toEqual([["Pérez, Ana", "809"], ['Dijo "hola"', "829"]]);
    expect(cells("Ana;809")).toEqual([["Ana", "809"]]);
    const bytes = (text: string) => new TextEncoder().encode(text).buffer;
    expect(await openFile("lista.CSV", bytes("\uFEFFNombre,Teléfono\nAna,809"))).toEqual([["Nombre", "Teléfono"], ["Ana", "809"]]);
    await expect(openFile("lista.xls", bytes("x"))).rejects.toThrow("guárdalo como .xlsx");
  });

  it("understands dates as people write them here", () => {
    for (const text of ["15/01/2027", "15/1/27", "15-01-2027", "15.1.2027", "15.01.27", "2027-01-15", "15-ene-27", "15 ene. 2027", "15 de enero de 2027"]) expect(toDay(text), text).toBe("2027-01-15");
    expect(toDay("5/1/2027")).toBe("2027-01-05");
    expect(toDay("5/1/2027", true)).toBe("2027-05-01");
    expect(toDay("30 sept 2026")).toBe("2026-09-30");
    for (const text of ["31/02/2027", "enero", "15/2027", "15 brumario 2027", "46037"]) expect(toDay(text), text).toBeNull();
  });

  it("tells money, days already paid and notes apart in one column", () => {
    const pesos = (n: number) => ({ pesos: n, days: 0, note: null });
    expect(["", "310", "-100", "37.5", "200 en fondo", "TIENE 1000 PESOS", "3", "0"].map(readAccount)).toEqual([
      pesos(0), pesos(310), pesos(-100), pesos(37.5), pesos(200), pesos(1000), { pesos: 0, days: 3, note: null }, pesos(0),
    ]);
    expect(readAccount("DOLOR EN LA RODILLA")).toEqual({ pesos: 0, days: 0, note: "Dolor en la rodilla" });
    expect(readAccount("Debe 100 del martes").note).toBe("Debe 100 del martes");
  });

  it("finds the columns by their headings, and the month first when the dates say so", async () => {
    const list = "Vencimiento,Celular,Apellidos,Nombre\n1/15/2027,8095550101,Pérez,Ana\n2/3/2027,8095550102,Gil,Luis";
    const { ready } = await check(cells(list));
    expect(ready.map((r) => [r.name, r.until, r.plan?.name])).toEqual([["Ana Pérez", "2027-01-15", "Mensualidad"], ["Luis Gil", "2027-02-03", "Mensualidad"]]);
  });

  it("shows what is ready and what needs fixing, and saves nothing yet", async () => {
    const { db, desk, plans: ids } = gym;
    await enroll(db, desk, "Rosa Núñez", { phone: "18095550103" });
    const list = ["Ana Pérez\t809-555-0101\t15/01/2027\tMensualidad", "Luis Gil\t\t20/12/2026\t", "rosa nuñez\t8095550103\t1/1/2027\t", "Carlos\t123\t\t", "Paola\t\t31/02/2027\t", "Omar\t\t1/2/2027\tVIP", "Ana Pérez\t8095550101\t\t", "\t809 555 0109\t\t", "Solo Nombre", "Pedro\t\t1/2/2097\t"].join("\n");
    const { ready, already, problems, doubts } = await check(cells(list), ids.Quincenal);
    expect(ready.map((r) => [r.name, r.phone, r.until, r.plan?.name ?? null])).toEqual([
      ["Ana Pérez", "18095550101", "2027-01-15", "Mensualidad"],
      ["Luis Gil", null, "2026-12-20", "Quincenal"],
      ["Carlos", null, null, null],
      ["Solo Nombre", null, null, null],
    ]);
    expect(already).toBe(1);
    expect(doubts.map((d) => [d.line, d.why])).toEqual([[4, "No se entiende el teléfono «123»: se queda sin él."]]);
    expect(problems.map((p) => [p.line, p.why])).toEqual([
      [5, "No se entiende la fecha «31/02/2027»."],
      [6, "No hay un plan llamado «VIP»."],
      [7, "Está repetido en la lista."],
      [8, "Falta el nombre."],
      [10, "La fecha «1/2/2097» está demasiado lejos."],
    ]);
    expect((await listMembers(db.sql, {}, TODAY)).total).toBe(1);
    await expect(check(cells(" \n"))).rejects.toThrow("Sube tu archivo o pega la lista");
  });
});

describe("the gym's own workbook", () => {
  it("is understood as it is: numbers, shifts, due dates, funds, notes and visits", async () => {
    const { ready, problems, doubts } = await check(await gymSheet());
    const told = ready.map((r) => [r.number, r.name, r.shift, r.byDay ? "día" : r.until, r.balance / 100, r.visits.reduce((n, v) => n + v.times, 0)]);
    expect(told).toEqual([
      [1, "Ana Pérez", "am", "2027-01-14", 0, 3],
      [2, "Luis Gil", "pm", "día", 310, 3],
      [3, "Rosa de la Cruz", "am", null, 950, 0],
      [4, "Carlos Matos", "pm", "día", -100, 1],
      [5, "Yokasta Reyes", "pm", "2026-11-30", 0, 0],
      [6, "Jose Peña", "am", "2027-01-14", 0, 1],
      [7, "Laura Santos", "am", "2027-01-03", 0, 2],
      [8, "Laura Santo", "pm", "día", 300, 0],
      [null, "Omar Contreras", null, null, 200, 0],
    ]);
    expect(ready.filter((r) => r.notes).map((r) => [r.name, r.notes])).toEqual([["Jose Peña", "Lesión en la rodilla"]]);
    expect(problems.map((p) => [p.line, p.why])).toEqual([[12, "Falta el nombre."], [13, "Está repetido en la lista."]]);
    expect(doubts.map((d) => [d.line, d.why])).toEqual([
      [6, "Ya pagó y empieza cuando venga: tendrá RD$950 en su fondo."],
      [7, "Queda debiendo RD$100."],
      [10, "Dice que vence el 3 ene 2026, pero vino el 29 dic 2026. Se tomó como 3 ene 2027."],
      [11, "Se parece a Laura Santos, de la fila 10. ¿Es la misma persona?"],
    ]);
  });

  it("comes in once, with everyone's number, money and visits, ready to work with", async () => {
    const { db, desk, plans: ids } = gym;
    const rows = await gymSheet();
    await expect(bringIn(rows, { staff: "desk" })).rejects.toThrow("Solo el dueño");
    expect((await Promise.all([bringIn(rows), bringIn(rows)])).map((b) => b.members).sort()).toEqual([0, 9]);

    const { rows: members } = await listMembers(db.sql, {}, TODAY);
    expect(members.map((m) => [m.id, m.name, m.standing.state, m.balance / 100])).toEqual([
      [1, "Ana Pérez", "active", 0],
      [4, "Carlos Matos", "daily", -100],
      [6, "Jose Peña", "active", 0],
      [8, "Laura Santo", "daily", 300],
      [7, "Laura Santos", "soon", 0],
      [2, "Luis Gil", "daily", 310],
      [1001, "Omar Contreras", "none", 200],
      [3, "Rosa de la Cruz", "none", 950],
      [5, "Yokasta Reyes", "expired", 0],
    ]);
    expect((await visitsInMonth(db.sql, "2026-12-01")).map((m) => [m.name, m.days])).toEqual([
      ["Ana Pérez", [21, 23, 28]], ["Carlos Matos", [28]], ["Jose Peña", [29]], ["Laura Santos", [21, 29]], ["Luis Gil", [21, 22, 22]],
    ]);
    expect((await dueMembers(db.sql, TODAY)).behind.map((m) => m.name)).toEqual(["Yokasta Reyes"]);
    expect(await membershipsOf(db.sql, 1)).toMatchObject([{ plan: "Mensualidad", startsOn: "2026-12-14", endsOn: "2027-01-14", imported: true, priceCents: 0 }]);
    expect(await movementsOf(db.sql, 2)).toMatchObject([{ concept: "Saldo de la lista anterior", balance: 31_000, imported: true }]);
    expect(await movementsOf(db.sql, 3)).toMatchObject([{ concept: "Mensualidad pagada, para cuando venga", balance: 95_000 }]);
    expect(await getMember(db.sql, 6, TODAY)).toMatchObject({ notes: "Lesión en la rodilla", imported: true, phone: null });

    // Renewals follow on, numbers carry on, and a visit from the list is not an entry marked today.
    expect(await sellOn(db, desk, TODAY, 1, ids.Mensualidad)).toBe("2027-02-14");
    expect(await enroll(db, desk, "Nueva Persona")).toBe(1002);
    expect((await checkIn(db, desk, 6, { force: false }, TODAY)).result).toBe("in");
  });

  it("can be taken back, except for whoever has been used since", async () => {
    const { db, desk, owner } = gym;
    const before = await enroll(db, desk, "Persona de Antes");
    await bringIn(await gymSheet());
    await checkIn(db, desk, 1, { force: false }, TODAY);
    const last = (await lastImport(db.sql))!;
    expect(last).toMatchObject({ fileName: "Lista.xlsx", members: 9, untouched: 8 });
    await expect(undoImport(db, desk, last.id)).rejects.toThrow("Solo el dueño");
    expect(await undoImport(db, owner, last.id)).toEqual({ removed: 8, kept: 1 });
    expect((await listMembers(db.sql, {}, TODAY)).rows.map((m) => m.name)).toEqual(["Ana Pérez", "Persona de Antes"]);
    expect(await lastImport(db.sql)).toBeNull();
    expect((await recentActivity(db.sql))[0].detail).toBe("Lista.xlsx: se quitaron 8 clientes y se quedaron 1, que ya tenían movimientos");
    await expect(undoImport(db, owner, last.id)).rejects.toThrow("ya no existe");

    // The corrected list brings back only who is missing, and each still gets their number.
    expect(await bringIn(await gymSheet())).toEqual({ members: 8, phones: 0 });
    expect((await getMember(db.sql, 8, TODAY))?.name).toBe("Laura Santo");
    expect((await getMember(db.sql, before, TODAY))?.imported).toBe(false);
  });

  it("can be written back in the same columns, and read again", async () => {
    const days = ["28/12/2026", "29/12/2026"];
    const csv = toCsv([["NO.", "NOMBRE", "TANDA", "M / D", "FECHA DE PAGO", "REFERENCIA", ...days], [1, "Ana Pérez", "AM", "M", "14/01/2027", null, 1, null], [2, "Luis Gil", "PM", "XDIARIO", null, 310, 1, 2]]);
    const { arrivals } = readRows(cells(csv.replace("\uFEFF", "")), plans, null, TODAY);
    expect(arrivals.map((a) => [a.number, a.name, a.shift, a.until, a.byDay, a.balance, a.visits])).toEqual([
      [1, "Ana Pérez", "am", "2027-01-14", false, 0, [{ day: "2026-12-28", times: 1 }]],
      [2, "Luis Gil", "pm", null, true, 31_000, [{ day: "2026-12-28", times: 1 }, { day: "2026-12-29", times: 2 }]],
    ]);
  });
});

describe("phones added to the workbook later", () => {
  /** The same workbook with one more column after the names: what is written there, by the number of each client. */
  const withPhones = async (heading: string | null, phones: Record<number, Cell>) => {
    const rows = await gymSheet();
    return rows.map((row, i) => [...row.slice(0, 2), i === 2 ? heading : (phones[Number(row[0])] ?? null), ...row.slice(2)]);
  };
  const phoneOf = async (id: number) => (await getMember(gym.db.sql, id, TODAY))?.phone ?? null;

  it("are read however they are written, with a heading or without one", async () => {
    const phones = { 1: 8095550101, 2: "(829) 555-0102", 3: "809-555-0103 / 829-555-0193", 4: "+34 612 345 678", 5: "NO TIENE", 6: "555-0106" };
    for (const heading of ["TELÉFONO", "Celular", "No. de teléfono", null]) {
      const { ready, doubts } = await check(await withPhones(heading, phones));
      expect(ready.slice(0, 6).map((r) => r.phone), String(heading)).toEqual(["18095550101", "18295550102", "18095550103", "34612345678", null, null]);
      expect(doubts.filter((d) => d.why.includes("teléfono")).map((d) => [d.name, d.why])).toEqual([["Jose Peña", "No se entiende el teléfono «555-0106»: se queda sin él."]]);
      expect(ready.map((r) => r.balance / 100)).toEqual([0, 310, 950, -100, 0, 0, 0, 300, 200]);
    }
  });

  it("complete the clients who had none, and change nothing else", async () => {
    const { db, owner, desk, plans: ids } = gym;
    await bringIn(await gymSheet());
    await savePhone(db, 2, "18095559999", false);
    await sellOn(db, desk, TODAY, 1, ids.Mensualidad);
    await archiveMember(db, owner, 8, true);
    const again = await withPhones("TELÉFONO", { 1: "809-555-0101", 2: "555-0102", 5: "555-0105", 7: "809-555-0107" });
    again[3][1] = "ANA PEREZ GOMEZ"; // Someone else now, with a number that is taken.
    again[9][1] = "LAURA SANTTOS"; // The same person, written with a slip.
    const look = await check(again);
    expect([look.ready.map((r) => r.name), look.already, look.phones.map((p) => p.id)]).toEqual([["Ana Perez Gomez"], 9, [7, 1]]);
    // Only whoever still has no phone is worth a word about one that cannot be read.
    expect(look.doubts.map((d) => d.name)).toEqual(["Yokasta Reyes"]);
    again[3][1] = "ANA PÉREZ";
    expect(await bringIn(again, { whatsappOk: true })).toEqual({ members: 0, phones: 2 });
    expect(await Promise.all([1, 2, 7, 8].map(phoneOf))).toEqual(["18095550101", "18095559999", "18095550107", null]);
    expect(await getMember(db.sql, 1, TODAY)).toMatchObject({ name: "Ana Pérez", whatsappOk: true, standing: { until: "2027-02-14" }, balance: -95_000 });
    expect((await recentActivity(db.sql))[0]).toMatchObject({ staff: owner.name, action: "Teléfonos completados", detail: "Lista.xlsx: 2" });
    expect(await bringIn(again)).toEqual({ members: 0, phones: 0 });
    expect((await listMembers(db.sql, {}, TODAY)).total).toBe(8);
  });

  it("are taken from a repeated line, and from the column of notes when that is where they are", () => {
    const rows = cells("NO.\tNOMBRE\tREFERENCIA\n1\tAna Pérez\t809-555-0101\n2\tLuis Gil\t8095550102\n3\tRosa Núñez\t150\n4\tOmar Cruz\t99999999\n5\tEva Díaz\t");
    const { arrivals } = readRows(rows, plans, null, TODAY);
    expect(arrivals.map((a) => [a.phone, a.balance / 100, a.notes])).toEqual([["18095550101", 0, null], ["18095550102", 0, null], [null, 150, null], [null, 0, "99999999"], [null, 0, null]]);
    const twice = readRows(cells("Nombre\tTeléfono\nAna Pérez\t\nana perez\t809-555-0101"), plans, null, TODAY);
    expect([twice.arrivals.map((a) => a.phone), twice.problems.map((p) => p.why)]).toEqual([["18095550101"], ["Está repetido en la lista."]]);
  });
});

describe("a plain list", () => {
  it("brings everyone in with their dates and no debt, and asks for WhatsApp only where there is a phone", async () => {
    const list = "Ana Pérez\t809-555-0101\t31/01/2027\tMensualidad\nLuis Gil\t829-555-0102\t20/12/2026\tMensualidad\nSin Plan";
    expect(await bringIn(cells(list), { whatsappOk: true })).toEqual({ members: 3, phones: 0 });
    const { rows } = await listMembers(gym.db.sql, {}, TODAY);
    expect(rows.map((m) => [m.name, m.standing.state, m.standing.until, m.balance, m.whatsappOk])).toEqual([
      ["Ana Pérez", "active", "2027-01-31", 0, true],
      ["Luis Gil", "expired", "2026-12-20", 0, true],
      ["Sin Plan", "none", null, 0, false],
    ]);
    expect(await sellOn(gym.db, gym.desk, TODAY, rows[0].id, gym.plans.Mensualidad)).toBe("2027-02-28");
  });
});
