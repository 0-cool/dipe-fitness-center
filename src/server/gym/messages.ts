import { addDays, daysBetween, shortDay, type Day } from "@/lib/dates";
import type { Standing } from "@/lib/membership";
import { pesos } from "@/lib/money";
import { DEFAULT_TEMPLATES, fill, firstName, isKind, unknownBlanks, whenInWords, type Blanks, type Kind } from "@/lib/templates";
import type { Database, Sql } from "../db";
import { listMembers, type MemberRow } from "./members";
import { Rule, ownerOnly, type Staff } from "./rule";

export type Templates = Record<Kind, string>;

export async function templates(sql: Sql): Promise<Templates> {
  const [row] = await sql<{ value: Partial<Templates> }>`select value from settings where key = 'templates'`;
  return { ...DEFAULT_TEMPLATES, ...row?.value };
}

export async function saveTemplate(db: Database, staff: Staff, kind: string, text: string): Promise<void> {
  ownerOnly(staff);
  if (!isKind(kind)) throw new Rule("Ese mensaje no existe.");
  const body = text.trim();
  if (body.length < 10) throw new Rule("El mensaje es demasiado corto.", "text");
  if (body.length > 600) throw new Rule("El mensaje es demasiado largo: 600 letras como máximo.", "text");
  const [wrong] = unknownBlanks(body);
  if (wrong !== undefined) throw new Rule(`{${wrong}} no es un dato que se pueda rellenar.`, "text");
  // The original is not kept as a change, so improving it later reaches whoever never rewrote it.
  const change = body === DEFAULT_TEMPLATES[kind] ? null : body;
  await db.sql`
    insert into settings (key, value, updated_by) values ('templates', jsonb_strip_nulls(jsonb_build_object(${kind}::text, ${change}::text)), ${staff.id})
    on conflict (key) do update set value = (settings.value - ${kind}::text) || excluded.value, updated_at = now(), updated_by = excluded.updated_by`;
}

/** The reminder that fits where a member stands, or null when there is nothing to remind. */
export const reminderKind = ({ state }: Standing): "soon" | "today" | "expired" | null =>
  state === "soon" || state === "today" || state === "expired" ? state : null;

type Reader = Pick<MemberRow, "id" | "name" | "plan" | "standing" | "balance">;

/** Writes a message for one client. A receipt for part of the price also says what is left to pay. */
export function compose(all: Templates, kind: Kind, member: Reader, extra: Blanks = {}): string {
  const body = fill(all[kind], {
    nombre: firstName(member.name),
    numero: String(member.id),
    plan: member.plan ?? "tu plan",
    fecha: member.standing.until ? shortDay(member.standing.until) : "",
    cuando: whenInWords(member.standing.days),
    saldo: member.balance > 0 ? `${pesos(member.balance)} a favor` : member.balance < 0 ? `debes ${pesos(-member.balance)}` : "al corriente",
    ...extra,
  });
  return kind === "receipt" && member.balance < 0 ? `${body} Te queda por pagar ${pesos(-member.balance)}.` : body;
}

/** WhatsApp opens with the text ready; this keeps note of it, so nobody is reminded twice. */
export async function logMessage(db: Database, staff: Staff, memberId: number, kind: Kind, body: string): Promise<void> {
  await db.sql`
    insert into messages (member_id, membership_id, kind, body, by_staff)
    select ${memberId}, (select id from memberships where member_id = ${memberId} and cancelled_at is null order by ends_on desc, id desc limit 1),
      ${kind}, ${body.slice(0, 1000)}, ${staff.id}
    where exists (select 1 from members where id = ${memberId})`;
}

export type Sent = { id: number; kind: Kind; at: Date; by: string };

/** The latest messages prepared for a client. Whether each was sent is only known in WhatsApp. */
export const messagesOf = (sql: Sql, memberId: number, limit = 5) =>
  sql<Sent>`
    select g.id, g.kind, g.at, s.name as by from messages g join staff s on s.id = g.by_staff
    where g.member_id = ${memberId} order by g.id desc limit ${limit}`;

export type Due = MemberRow & { reminded: Date | null };

/** Everyone whose membership ends soon, ends today or ended lately, soonest first. */
export async function dueMembers(sql: Sql, today: Day, { ahead = 7, behind = 30 } = {}): Promise<Record<"today" | "ahead" | "behind", Due[]>> {
  const ids = await sql<{ id: number; reminded: Date | null }>`
    select m.id, (select max(g.at) from messages g where g.member_id = m.id and g.kind in ('soon', 'today', 'expired')) as reminded
    from members m
    where m.archived_at is null and not m.by_day and (
      select max(s.ends_on) from memberships s where s.member_id = m.id and s.cancelled_at is null and not s.day_pass
    ) between ${addDays(today, -behind)}::date and ${addDays(today, ahead)}::date`;
  if (!ids.length) return { today: [], ahead: [], behind: [] };
  const reminded = new Map(ids.map((r) => [r.id, r.reminded]));
  const { rows } = await listMembers(sql, { ids: [...reminded.keys()], limit: ids.length }, today);
  const due = rows.filter((r) => r.standing.until && r.standing.state !== "paid").map((r) => ({ ...r, reminded: reminded.get(r.id) ?? null }));
  const distance = (r: Due) => daysBetween(today, r.standing.until!);
  const sorted = due.toSorted((a, b) => distance(a) - distance(b));
  return {
    today: sorted.filter((r) => distance(r) === 0),
    ahead: sorted.filter((r) => distance(r) > 0),
    behind: sorted.filter((r) => distance(r) < 0).reverse(),
  };
}
