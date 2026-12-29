import { addDays, addMonths, dayOfMonth, isDay, type Day } from "@/lib/dates";
import { renewsOn } from "@/lib/membership";
import { toPhone } from "@/lib/phone";
import type { Database, Sql } from "../db";
import { record } from "./log";
import type { Plan } from "./plans";
import { Rule, ownerOnly, type Staff } from "./rule";

const MOST = 3000;

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** Splits what was pasted, from Excel (tabs) or a CSV file (commas or semicolons, with quotes). */
export function cells(text: string): string[][] {
  const mark = text.includes("\t") ? "\t" : text.includes(";") ? ";" : ",";
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i];
      else quoted = false;
    } else if (c === '"' && row[row.length - 1] === "") quoted = true;
    else if (c === mark) row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  return rows.map((row) => row.map(tidy));
}

const COLUMNS = {
  name: /^(nombres?|clientes?|miembros?|nombre y apellidos?|nombre completo)$/,
  surname: /^apellidos?$/,
  phone: /^(telefonos?|tel|celular|cel|movil|whatsapp|numero de telefono)$/,
  until: /^(vence|vencimiento|fecha de vencimiento|hasta|fecha fin|fin)$/,
  plan: /^(plan|membresia|tipo|tipo de membresia)$/,
};
type Column = keyof typeof COLUMNS;

/** Which column is which: by the headings if there are any, or in the order asked for. */
function columns(first: string[]): { at: Partial<Record<Column, number>>; headed: boolean } {
  const at: Partial<Record<Column, number>> = {};
  first.forEach((cell, i) => {
    for (const [column, names] of Object.entries(COLUMNS)) if (names.test(plain(cell).replace(/[.:]/g, ""))) at[column as Column] ??= i;
  });
  return at.name === undefined ? { at: { name: 0, phone: 1, until: 2, plan: 3 }, headed: false } : { at, headed: true };
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** 5/1/2027 is 5 January here, unless some other date in the list only makes sense with the month first. */
const monthFirst = (dates: string[]) => {
  const pairs = dates.map((d) => d.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}$/)).filter((m) => m !== null);
  return pairs.some((m) => Number(m[2]) > 12) && !pairs.some((m) => Number(m[1]) > 12);
};

export function toDay(text: string, american = false): Day | null {
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const numbers = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  const words = plain(text).match(/^(\d{1,2})[\s-]+(?:de )?([a-z]+)\.?[\s-]+(?:de |del )?(\d{4}|\d{2})$/);
  let parts: [string, string, string];
  if (iso) parts = [iso[1], iso[2], iso[3]];
  else if (numbers) parts = american ? [numbers[3], numbers[1], numbers[2]] : [numbers[3], numbers[2], numbers[1]];
  else if (words) parts = [words[3], String(MONTHS.indexOf(words[2].slice(0, 3)) + 1), words[1]];
  else return null;
  const [year, month, date] = parts;
  const day = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, "0")}-${date.padStart(2, "0")}`;
  return isDay(day) ? day : null;
}

export type Ready = { line: number; name: string; phone: string | null; until: Day | null; plan: Pick<Plan, "id" | "name" | "unit" | "count"> | null };
export type Check = { ready: Ready[]; problems: { line: number; name: string; why: string }[]; already: number };

/** Reads the list and says, line by line, what can come in and what needs fixing. Nothing is saved. */
export async function checkList(sql: Sql, text: string, plans: Plan[], usualPlanId: number | null, today: Day): Promise<Check> {
  const rows = cells(text)
    .map((row, i) => ({ row, line: i + 1 }))
    .filter(({ row }) => row.some(Boolean));
  if (!rows.length) throw new Rule("Pega tu lista en el cuadro.", "list");
  if (rows.length > MOST) throw new Rule(`Son demasiadas líneas. Pega hasta ${MOST.toLocaleString("en-US")} cada vez.`, "list");
  const { at, headed } = columns(rows[0].row);
  if (headed) rows.shift();
  const read = (row: string[], column: Column) => (at[column] === undefined ? "" : (row[at[column]] ?? ""));
  const american = monthFirst(rows.map(({ row }) => read(row, "until")));

  const known = new Map<string, (string | null)[]>();
  for (const m of await sql<{ name: string; phone: string | null }>`select name, phone from members where archived_at is null`)
    known.set(plain(m.name), [...(known.get(plain(m.name)) ?? []), m.phone]);

  const check: Check = { ready: [], problems: [], already: 0 };
  const seen = new Set<string>();
  for (const { row, line } of rows) {
    const name = tidy(`${read(row, "name")} ${read(row, "surname")}`).slice(0, 80);
    const wrong = (why: string) => check.problems.push({ line, name, why });
    if (name.length < 3 || !/\p{L}{2}/u.test(name)) {
      wrong("Falta el nombre.");
      continue;
    }
    const [phoneText, untilText, planText] = [read(row, "phone"), read(row, "until"), read(row, "plan")];
    const phone = phoneText ? toPhone(phoneText) : null;
    if (phoneText && !phone) {
      wrong(`No se entiende el teléfono «${phoneText}».`);
      continue;
    }
    // The same name with the same phone, or with one of the two phones missing, is the same person.
    if (known.get(plain(name))?.some((other) => other === phone || other === null || phone === null)) {
      check.already++;
      continue;
    }
    const key = `${plain(name)}|${phone}`;
    if (seen.has(key)) {
      wrong("Está repetido en la lista.");
      continue;
    }
    const until = untilText ? toDay(untilText, american) : null;
    if (untilText && !until) {
      wrong(`No se entiende la fecha «${untilText}».`);
      continue;
    }
    if (until && (until < addDays(today, -3 * 366) || until > addDays(today, 3 * 366))) {
      wrong(`La fecha «${untilText}» está demasiado lejos.`);
      continue;
    }
    const plan = planText ? plans.find((p) => plain(p.name) === plain(planText)) : plans.find((p) => p.id === usualPlanId);
    if (until && !plan) {
      wrong(planText ? `No hay un plan llamado «${planText}».` : "Falta el plan.");
      continue;
    }
    seen.add(key);
    check.ready.push({ line, name, phone, until, plan: (until && plan) || null });
  }
  return check;
}

/** When a membership that ends on a day began, going by its plan. Never later than today. */
function startOf(until: Day, { unit, count }: Pick<Plan, "unit" | "count">, today: Day): Day {
  const start = unit === "month" ? addMonths(until, -count) : addDays(until, unit === "week" ? -7 * count : 1 - count);
  return start > today ? (until < today ? until : today) : start;
}

/** Brings in everyone the check found ready. Running it twice brings in nobody twice. */
export async function importList(db: Database, staff: Staff, text: string, plans: Plan[], usualPlanId: number | null, whatsappOk: boolean, today: Day): Promise<number> {
  ownerOnly(staff);
  return db.transaction(async (sql) => {
    await sql`select pg_advisory_xact_lock(1001)`;
    const { ready } = await checkList(sql, text, plans, usualPlanId, today);
    if (!ready.length) return 0;
    // Numbers are taken first, so each membership knows whose it is and everything goes in with two trips.
    const ids = (await sql<{ id: number }>`select nextval(pg_get_serial_sequence('members', 'id'))::int as id from generate_series(1, ${ready.length}::int)`).map((r) => r.id);
    await sql`
      insert into members (id, name, phone, whatsapp_ok_at, created_by) overriding system value
      select id, name, phone, case when ${whatsappOk}::boolean and phone is not null then now() end, ${staff.id}::int
      from unnest(${ids}::int[], ${ready.map((r) => r.name)}::text[], ${ready.map((r) => r.phone)}::text[]) as r (id, name, phone)`;
    const sold = ready.flatMap((r, i) => (r.until && r.plan ? [{ member: ids[i], plan: r.plan, start: startOf(r.until, r.plan, today), until: r.until }] : []));
    await sql`
      insert into memberships (request_id, member_id, plan_id, plan_name, price_cents, unit, starts_on, ends_on, anchor_day, imported, created_by)
      select gen_random_uuid(), member, plan, name, 0, unit, starts, ends, anchor, true, ${staff.id}::int
      from unnest(${sold.map((s) => s.member)}::int[], ${sold.map((s) => s.plan.id)}::int[], ${sold.map((s) => s.plan.name)}::text[], ${sold.map((s) => s.plan.unit)}::text[],
        ${sold.map((s) => s.start)}::date[], ${sold.map((s) => s.until)}::date[], ${sold.map((s) => dayOfMonth(renewsOn({ endsOn: s.until, unit: s.plan.unit })))}::int[]) as r (member, plan, name, unit, starts, ends, anchor)`;
    await record(sql, staff, "Lista importada", `${ready.length} clientes`);
    return ready.length;
  });
}
