import { addDays, isBirthday, timeOf, type Day } from "@/lib/dates";
import { mayTrain, type Standing } from "@/lib/membership";
import type { Database, Sql } from "../db";
import { record } from "./log";
import { getMember } from "./members";
import { Rule, type Staff } from "./rule";

/** Marking someone twice in this many hours is a slip, not a second visit. */
const REPEAT_HOURS = 2;

type Who = { name: string; standing: Standing; owed: number; birthday: boolean };
export type Entry = Who &
  (
    | { result: "in" }
    | { result: "repeated"; at: Date }
    /** Not paid up. The desk decides, and `force` says so. */
    | { result: "stopped" }
  );

export async function checkIn(db: Database, staff: Staff, memberId: number, { force }: { force: boolean }, today: Day): Promise<Entry> {
  return db.transaction(async (sql) => {
    await sql`select 1 from members where id = ${memberId} for update`;
    const member = await getMember(sql, memberId, today);
    if (!member || member.archived) throw new Rule("Ese cliente no existe.");
    const { name, standing, owed } = member;
    const who = { name, standing, owed, birthday: member.birthday !== null && isBirthday(member.birthday, today) };
    const [recent] = await sql<{ at: Date }>`
      select at from check_ins
      where member_id = ${memberId} and day >= ${addDays(today, -1)} and at > now() - make_interval(hours => ${REPEAT_HOURS}) order by at desc limit 1`;
    if (recent) return { result: "repeated", at: recent.at, ...who };
    if (!mayTrain(standing) && !force) return { result: "stopped", ...who };
    await sql`insert into check_ins (member_id, day, by_staff, state) values (${memberId}, ${today}, ${staff.id}, ${standing.state})`;
    return { result: "in", ...who };
  });
}

/** Takes back an entry marked for the wrong person. Past days stay as they were. */
export async function undoCheckIn(db: Database, staff: Staff, id: number, today: Day): Promise<void> {
  await db.transaction(async (sql) => {
    const [gone] = await sql<{ member_id: number; at: Date }>`delete from check_ins where id = ${id} and day = ${today} returning member_id, at`;
    if (!gone) throw new Rule("Solo se puede quitar una entrada de hoy.");
    await record(sql, staff, "Entrada quitada", `Marcada a las ${timeOf(gone.at)}`, gone.member_id);
  });
}

export type Visit = { id: number; memberId: number; name: string; at: Date; state: Standing["state"] };

export const visitsOn = (sql: Sql, day: Day, limit = 200) =>
  sql<Visit>`
    select c.id, c.member_id as "memberId", m.name, c.at, c.state
    from check_ins c join members m on m.id = c.member_id where c.day = ${day} order by c.at desc, c.id desc limit ${limit}`;

/** Days a member came, from one day on. */
export const visitDays = async (sql: Sql, memberId: number, from: Day) =>
  (await sql<{ day: Day }>`select distinct day from check_ins where member_id = ${memberId} and day >= ${from} order by day`).map((r) => r.day);

/** Entries at each hour of the day, with the quiet hours in between at zero. */
export async function visitsByHour(sql: Sql, from: Day, to: Day): Promise<{ hour: number; visits: number }[]> {
  const rows = await sql<{ hour: number; visits: number }>`
    select extract(hour from at at time zone 'America/Santo_Domingo')::int as hour, count(*) as visits
    from check_ins where day between ${from} and ${to} group by 1 order by 1`;
  if (!rows.length) return [];
  const [first, last] = [rows[0].hour, rows.at(-1)!.hour];
  return Array.from({ length: last - first + 1 }, (_, i) => ({ hour: first + i, visits: rows.find((r) => r.hour === first + i)?.visits ?? 0 }));
}
