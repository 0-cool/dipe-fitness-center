import type { Day } from "@/lib/dates";
import type { Sql } from "../db";

export type Numbers = { members: number; current: number; plans: number; visits: number; takenCents: number };

/** The state of the gym today, for the owner's first screen. */
export async function numbersToday(sql: Sql, today: Day): Promise<Numbers> {
  const [row] = await sql<Numbers>`
    select
      (select count(*) from members where archived_at is null) as members,
      (select count(distinct s.member_id) from memberships s join members m on m.id = s.member_id
        where s.cancelled_at is null and not s.day_pass and m.archived_at is null and ${today}::date between s.starts_on and s.ends_on) as current,
      (select count(*) from plans where active) as plans,
      (select count(*) from check_ins where day = ${today}) as visits,
      (select coalesce(sum(amount_cents), 0) from payments where day = ${today} and voided_at is null) as "takenCents"`;
  return row;
}

/** Who has a birthday today. Those born on 29 February have it on the 28th in ordinary years. */
export const birthdaysOn = (sql: Sql, today: Day) =>
  sql<{ id: number; name: string }>`
    select id, name from members
    where archived_at is null and (
      to_char(birthday, 'MM-DD') = ${today.slice(5)}
      or (to_char(birthday, 'MM-DD') = '02-29' and ${today.slice(5)} = '02-28' and extract(day from ${today}::date + 1) = 1)
    ) order by name limit 20`;
