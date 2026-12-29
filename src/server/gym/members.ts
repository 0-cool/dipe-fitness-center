import type { Day } from "@/lib/dates";
import { addDays } from "@/lib/dates";
import { SOON, type Standing } from "@/lib/membership";
import { showPhone } from "@/lib/phone";
import type { Database, Sql } from "../db";
import { record } from "./log";
import { Rule, ownerOnly, type Staff } from "./rule";
import { standingFrom, type Period } from "./standing";

export type MemberRow = {
  id: number;
  name: string;
  phone: string | null;
  /** Has agreed to be written to by WhatsApp. */
  whatsappOk: boolean;
  standing: Standing;
  plan: string | null;
  owed: number;
  lastVisit: Day | null;
};

export type MemberInput = {
  name: string;
  phone: string | null;
  whatsappOk: boolean;
  birthday: Day | null;
  emergencyContact: string | null;
  notes: string | null;
};

/** Accents and capitals never get in the way of finding someone. */
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

type Raw = Omit<MemberRow, "standing"> & { periods: Period[] | null };

const toRow = ({ id, name, phone, whatsappOk, plan, owed, lastVisit, periods }: Raw, today: Day): MemberRow => ({
  id,
  name,
  phone,
  whatsappOk,
  plan,
  owed,
  lastVisit,
  standing: standingFrom(periods ?? [], today),
});

export type Filter = "all" | "current" | "soon" | "expired" | "none" | "owing";
export const PAGE = 50;

type Search = { text?: string; filter?: Filter; ids?: number[]; archived?: boolean; page?: number; limit?: number };

/** Members with how they stand today, found by name, phone or member number. */
export async function listMembers(
  sql: Sql,
  { text = "", filter = "all", ids, archived = false, page = 1, limit = PAGE }: Search,
  today: Day,
): Promise<{ rows: MemberRow[]; total: number }> {
  const words = plain(text).split(/\s+/).filter(Boolean).slice(0, 5).map((w) => `%${escapeLike(w)}%`);
  /** Whoever has a name starting like this comes before names that merely contain it. */
  const starts = words.length ? `% ${words[0].slice(1)}` : null;
  const digits = text.replace(/\D/g, "");
  const byNumber = /^#?\d{1,6}$/.test(text.trim()) ? Number(digits) : null;
  const byPhone = digits.length >= 4 ? `%${digits}%` : null;
  const raw = await sql<Raw & { total: number }>`
    with found as (
      select m.id, m.name, m.phone, m.whatsapp_ok_at is not null as "whatsappOk", m.search,
        s.periods, s.until, s.covered, s.plan, coalesce(s.sold, 0) - coalesce(p.paid, 0) as owed, c.last_visit as "lastVisit"
      from members m
      left join lateral (
        select json_agg(json_build_array(starts_on, ends_on) order by starts_on, id) as periods,
          max(ends_on) as until,
          bool_or(${today}::date between starts_on and ends_on) as covered,
          sum(price_cents) as sold,
          (array_agg(plan_name order by (starts_on <= ${today}::date) desc, starts_on desc, id desc))[1] as plan
        from memberships where member_id = m.id and cancelled_at is null
      ) s on true
      left join lateral (
        select sum(y.amount_cents) as paid from payments y join memberships x on x.id = y.membership_id
        where x.member_id = m.id and x.cancelled_at is null and y.voided_at is null
      ) p on true
      left join lateral (select max(day) as last_visit from check_ins where member_id = m.id) c on true
      where (m.archived_at is null or ${archived}::boolean)
        and (${ids ?? null}::int[] is null or m.id = any (${ids ?? null}::int[]))
        and (
          cardinality(${words}::text[]) = 0
          or m.search like all (${words}::text[])
          or m.id = ${byNumber}::int
          or m.phone like ${byPhone}::text
        )
    )
    select id, name, phone, "whatsappOk", periods, plan, owed, "lastVisit", count(*) over () as total
    from found
    where case ${filter}::text
      when 'current' then covered
      when 'soon' then covered and until <= ${addDays(today, SOON)}::date
      when 'expired' then until < ${today}::date
      when 'none' then until is null
      when 'owing' then owed > 0
      else true end
    order by (id = ${byNumber}::int) desc nulls last, (' ' || search like ${starts}::text) desc nulls last, search, id
    limit ${limit} offset ${(Math.max(1, page) - 1) * limit}`;
  return { rows: raw.map((row) => toRow(row, today)), total: raw[0]?.total ?? 0 };
}

export type Member = MemberRow & Pick<MemberInput, "birthday" | "emergencyContact" | "notes"> & { since: Date; archived: boolean };

export async function getMember(sql: Sql, id: number, today: Day): Promise<Member | null> {
  const { rows } = await listMembers(sql, { ids: [id], archived: true }, today);
  const [more] = await sql<Pick<Member, "birthday" | "emergencyContact" | "notes" | "since" | "archived">>`
    select birthday, emergency_contact as "emergencyContact", notes, created_at as since, archived_at is not null as archived
    from members where id = ${id}`;
  return more && rows[0] ? { ...rows[0], ...more } : null;
}

const shown = (phone: string | null) => (phone ? showPhone(phone) : "ninguno");

/** Someone else already using a phone. Families share numbers, so this is a question, not an error. */
export const samePhone = async (sql: Sql, phone: string, except: number | null) =>
  (
    await sql<{ id: number; name: string }>`
      select id, name from members where phone = ${phone} and archived_at is null and id is distinct from ${except}::int order by id limit 1`
  )[0] ?? null;

export async function addMember(db: Database, staff: Staff, input: MemberInput): Promise<number> {
  const [{ id }] = await db.sql<{ id: number }>`
    insert into members (name, phone, whatsapp_ok_at, birthday, emergency_contact, notes, created_by)
    values (${input.name}, ${input.phone}, case when ${input.whatsappOk}::boolean then now() end, ${input.birthday},
      ${input.emergencyContact}, ${input.notes}, ${staff.id})
    returning id`;
  return id;
}

export async function editMember(db: Database, staff: Staff, id: number, input: MemberInput): Promise<void> {
  await db.transaction(async (sql) => {
    const [before] = await sql<{ name: string; phone: string | null }>`select name, phone from members where id = ${id} for update`;
    if (!before) throw new Rule("Ese cliente no existe.");
    await sql`
      update members set name = ${input.name}, phone = ${input.phone}, birthday = ${input.birthday},
        emergency_contact = ${input.emergencyContact}, notes = ${input.notes},
        whatsapp_ok_at = case when not ${input.whatsappOk}::boolean then null else coalesce(whatsapp_ok_at, now()) end
      where id = ${id}`;
    const changes = [
      before.name !== input.name && `Nombre: ${input.name}, antes ${before.name}`,
      before.phone !== input.phone && `Teléfono: ${shown(input.phone)}, antes ${shown(before.phone)}`,
    ].filter(Boolean);
    if (changes.length) await record(sql, staff, "Datos del cliente", changes.join(". "), id);
  });
}

/** Hides someone from every list. Their payments and visits stay in the books. */
export async function archiveMember(db: Database, staff: Staff, id: number, archived: boolean): Promise<void> {
  ownerOnly(staff);
  await db.transaction(async (sql) => {
    const rows = await sql`update members set archived_at = case when ${archived}::boolean then now() end where id = ${id} returning id`;
    if (!rows.length) throw new Rule("Ese cliente no existe.");
    await record(sql, staff, archived ? "Cliente archivado" : "Cliente recuperado", "", id);
  });
}
