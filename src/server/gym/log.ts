import type { Sql } from "../db";
import type { Staff } from "./rule";

/** Leaves a line in the gym's record: who did it, to whom, and what. */
export const record = (sql: Sql, staff: Staff, action: string, detail: string, memberId: number | null = null) =>
  sql`insert into activity (staff_id, member_id, action, detail) values (${staff.id}, ${memberId}, ${action}, ${detail})`;

export type Entry = { id: number; at: Date; staff: string; member_id: number | null; member: string | null; action: string; detail: string };

export const recentActivity = (sql: Sql, limit = 60) =>
  sql<Entry>`
    select a.id, a.at, s.name as staff, a.member_id, m.name as member, a.action, a.detail
    from activity a join staff s on s.id = a.staff_id left join members m on m.id = a.member_id
    order by a.id desc limit ${limit}`;
