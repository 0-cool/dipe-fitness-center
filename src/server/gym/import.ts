import { addDays, addMonths, dayOfMonth, type Day } from "@/lib/dates";
import { renewsOn, type Length } from "@/lib/membership";
import { almostSame, plain } from "@/lib/names";
import type { Database, Sql } from "../db";
import { record } from "./log";
import type { Plan } from "./plans";
import { Rule, ownerOnly, type Staff } from "./rule";
import { cells, readRows, samePerson, type Arrival, type Cell, type Reading } from "./sheet";

const MOST = 5000;

/** Opens a file from Excel, or the text of a CSV. */
export async function openFile(name: string, bytes: ArrayBuffer): Promise<Cell[][]> {
  if (/\.csv$/i.test(name)) return cells(new TextDecoder().decode(bytes).replace(/^\uFEFF/, ""));
  if (!/\.xlsx$/i.test(name)) throw new Rule("El archivo tiene que ser de Excel (.xlsx) o CSV. Si es más viejo, ábrelo y guárdalo como .xlsx.", "file");
  const { readSheet } = await import("read-excel-file/universal-single-thread");
  try {
    return (await readSheet(bytes)) as Cell[][];
  } catch (error) {
    console.error("The spreadsheet could not be read", error);
    throw new Rule("No se pudo abrir el archivo. Ábrelo en Excel, guárdalo otra vez y prueba de nuevo.", "file");
  }
}

export type Check = Omit<Reading, "arrivals"> & {
  ready: Arrival[];
  /** People already registered. Nothing about them changes, except a phone nobody had. */
  already: number;
  phones: { id: number; phone: string }[];
};

/** Reads the list and says what will come in and what needs fixing. Nothing is saved. */
export async function checkRows(sql: Sql, rows: Cell[][], plans: Plan[], usualPlanId: number | null, today: Day): Promise<Check> {
  if (!rows.some((row) => row.some((cell) => cell !== null && cell !== ""))) throw new Rule("Sube tu archivo o pega la lista.", "list");
  if (rows.length > MOST) throw new Rule(`Son demasiadas filas. Trae hasta ${MOST.toLocaleString("en-US")} cada vez.`, "list");
  const { arrivals, problems, doubts } = readRows(rows, plans, plans.find((p) => p.id === usualPlanId) ?? null, today);

  type Known = { id: number; plain: string; phone: string | null };
  // Archived clients count too: a list that still has them must not bring them back.
  const members = (await sql<{ id: number; name: string; phone: string | null }>`select id, name, phone from members`).map(
    ({ id, name, phone }): Known => ({ id, plain: plain(name), phone }),
  );
  const byNumber = new Map(members.map((m) => [m.id, m]));
  const byName = Map.groupBy(members, (m) => m.plain);
  /**
   * Who someone in the list already is here. With their number, a corrected
   * spelling or another phone does not make them someone new. Without it, the
   * same name with two different phones is two people.
   */
  const find = ({ name, phone, number }: Arrival): Known | undefined => {
    const bare = plain(name);
    const numbered = number === null ? undefined : byNumber.get(number);
    if (numbered && (numbered.plain === bare || almostSame(numbered.plain, bare))) return numbered;
    return byName.get(bare)?.find((m) => samePerson(m.phone, phone));
  };

  const ready: Arrival[] = [];
  const phones = new Map<number, string>();
  /** Lines of clients who are here with no phone: one that cannot be read matters for them too. */
  const missing = new Set<number>();
  for (const arrival of arrivals) {
    const member = find(arrival);
    if (!member) ready.push(arrival);
    else if (member.phone === null) {
      missing.add(arrival.line);
      if (arrival.phone) phones.set(member.id, arrival.phone);
    }
  }
  const lines = new Set(ready.map((a) => a.line));
  return {
    ready,
    problems,
    doubts: doubts.filter((d) => lines.has(d.line) || (d.about === "phone" && missing.has(d.line))),
    already: arrivals.length - ready.length,
    phones: [...phones].map(([id, phone]) => ({ id, phone })),
  };
}

/** When a membership that ends on a day began, going by its plan. Never later than today. */
function startOf(until: Day, { unit, count }: Length, today: Day): Day {
  const start = unit === "month" ? addMonths(until, -count) : addDays(until, unit === "week" ? -7 * count : 1 - count);
  return start > today ? (until < today ? until : today) : start;
}

type Options = { fileName: string; usualPlanId: number | null; whatsappOk: boolean };

export type Brought = { members: number; phones: number };

/** Brings in everyone the check found ready, and the phones that were missing. Running it twice brings in nobody twice. */
export async function importRows(db: Database, staff: Staff, rows: Cell[][], plans: Plan[], { fileName, usualPlanId, whatsappOk }: Options, today: Day): Promise<Brought> {
  ownerOnly(staff);
  return db.transaction(async (sql) => {
    await sql`select pg_advisory_xact_lock(1001)`;
    const { ready, phones } = await checkRows(sql, rows, plans, usualPlanId, today);
    if (phones.length) {
      await sql`
        update members set phone = r.phone, whatsapp_ok_at = case when ${whatsappOk}::boolean then now() end
        from unnest(${phones.map((p) => p.id)}::int[], ${phones.map((p) => p.phone)}::text[]) as r (id, phone) where members.id = r.id and members.phone is null`;
      await record(sql, staff, "Teléfonos completados", `${fileName}: ${phones.length}`);
    }
    if (!ready.length) return { members: 0, phones: phones.length };

    const visits = ready.flatMap((r, i) => r.visits.flatMap(({ day, times }) => Array.from({ length: times }, () => ({ i, day }))));
    const [{ id: importId }] = await sql<{ id: number }>`
      insert into imports (file_name, members, visits, by_staff) values (${fileName}, ${ready.length}, ${visits.length}, ${staff.id}) returning id`;

    // Everyone keeps the number they had in the list, if it is free. The rest get the next ones.
    const used = new Set((await sql<{ id: number }>`select id from members where id < 1000`).map((m) => m.id));
    const kept = ready.map(({ number }) => (number !== null && !used.has(number) && used.add(number) ? number : null));
    const fresh = (await sql<{ id: number }>`
      select nextval(pg_get_serial_sequence('members', 'id'))::int as id from generate_series(1, ${kept.filter((n) => n === null).length}::int)`).map((r) => r.id);
    const ids = kept.map((number) => number ?? fresh.shift()!);

    // One trip per table, however long the list is.
    await sql`
      insert into members (id, name, phone, whatsapp_ok_at, shift, by_day, notes, import_id, created_by) overriding system value
      select id, name, phone, case when ${whatsappOk}::boolean and phone is not null then now() end, shift, by_day, notes, ${importId}::int, ${staff.id}::int
      from unnest(${ids}::int[], ${ready.map((r) => r.name)}::text[], ${ready.map((r) => r.phone)}::text[], ${ready.map((r) => r.shift)}::text[],
        ${ready.map((r) => r.byDay)}::boolean[], ${ready.map((r) => r.notes)}::text[]) as r (id, name, phone, shift, by_day, notes)`;

    const sold = ready.flatMap((r, i) => (r.until && r.plan ? [{ member: ids[i], plan: r.plan, start: startOf(r.until, r.plan, today), until: r.until }] : []));
    await sql`
      insert into memberships (request_id, member_id, plan_id, plan_name, price_cents, unit, starts_on, ends_on, anchor_day, imported, created_by)
      select gen_random_uuid(), member, plan, name, 0, unit, starts, ends, anchor, true, ${staff.id}::int
      from unnest(${sold.map((s) => s.member)}::int[], ${sold.map((s) => s.plan.id)}::int[], ${sold.map((s) => s.plan.name)}::text[], ${sold.map((s) => s.plan.unit)}::text[],
        ${sold.map((s) => s.start)}::date[], ${sold.map((s) => s.until)}::date[], ${sold.map((s) => dayOfMonth(renewsOn({ endsOn: s.until, unit: s.plan.unit })))}::int[]) as r (member, plan, name, unit, starts, ends, anchor)`;

    const accounts = ready.flatMap((r, i) => (r.balance ? [{ member: ids[i], cents: r.balance, concept: r.concept }] : []));
    await sql`
      insert into adjustments (request_id, member_id, concept, amount_cents, day, imported, by_staff)
      select gen_random_uuid(), member, concept, cents, ${today}::date, true, ${staff.id}::int
      from unnest(${accounts.map((a) => a.member)}::int[], ${accounts.map((a) => a.concept)}::text[], ${accounts.map((a) => a.cents)}::int[]) as r (member, concept, cents)`;

    await sql`
      insert into check_ins (member_id, day, at, state, by_staff)
      select member, day, null, null, ${staff.id}::int from unnest(${visits.map((v) => ids[v.i])}::int[], ${visits.map((v) => v.day)}::date[]) as r (member, day)`;

    await record(sql, staff, "Lista importada", `${fileName}: ${ready.length} clientes y ${visits.length} entradas`);
    return { members: ready.length, phones: phones.length };
  });
}

export type Imported = { id: number; fileName: string; at: Date; members: number; /** Clients nobody has touched since. */ untouched: number };

/** The latest import, while it can still be taken back. */
export async function lastImport(sql: Sql): Promise<Imported | null> {
  const [last] = await sql<Omit<Imported, "untouched">>`select id, file_name as "fileName", at, members from imports order by id desc limit 1`;
  return last ? { ...last, untouched: (await untouched(sql, last.id)).length } : null;
}

/** Clients of an import with nothing of their own yet: no payment, sale, entry, message or change. */
async function untouched(sql: Sql, importId: number): Promise<number[]> {
  const rows = await sql<{ id: number }>`
    select m.id from members m
    where m.import_id = ${importId}
      and not exists (select 1 from payments where member_id = m.id)
      and not exists (select 1 from memberships where member_id = m.id and not imported)
      and not exists (select 1 from adjustments where member_id = m.id and not imported)
      and not exists (select 1 from check_ins where member_id = m.id and at is not null)
      and not exists (select 1 from messages where member_id = m.id)
      and not exists (select 1 from activity where member_id = m.id)`;
  return rows.map((r) => r.id);
}

/**
 * Takes an import back, to try with a corrected list. Whoever has already been
 * used stays, because their payments and visits are real.
 */
export async function undoImport(db: Database, staff: Staff, importId: number): Promise<{ removed: number; kept: number }> {
  ownerOnly(staff);
  return db.transaction(async (sql) => {
    await sql`select pg_advisory_xact_lock(1001)`;
    const [last] = await sql<{ file_name: string }>`select file_name from imports where id = ${importId}`;
    if (!last) throw new Rule("Esa importación ya no existe.");
    const ids = await untouched(sql, importId);
    await sql`delete from check_ins where member_id = any (${ids}::int[])`;
    await sql`delete from adjustments where member_id = any (${ids}::int[])`;
    await sql`delete from memberships where member_id = any (${ids}::int[])`;
    await sql`delete from members where id = any (${ids}::int[])`;
    const [{ kept }] = await sql<{ kept: number }>`select count(*) as kept from members where import_id = ${importId}`;
    // The rest are clients like any other from now on.
    await sql`update members set import_id = null where import_id = ${importId}`;
    await sql`delete from imports where id = ${importId}`;
    await record(sql, staff, "Importación deshecha", `${last.file_name}: se quitaron ${ids.length} clientes${kept ? ` y se quedaron ${kept}, que ya tenían movimientos` : ""}`);
    return { removed: ids.length, kept };
  });
}
