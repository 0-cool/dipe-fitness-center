import { addDays, type Day } from "@/lib/dates";
import { standing, type Standing } from "@/lib/membership";

/** One membership, from its first day to its last. */
export type Period = [startsOn: Day, endsOn: Day];

export type Days = {
  /** Pays each time they come. */
  byDay: boolean;
  /** Has a day pass for today. */
  dayPaid: boolean;
};

/**
 * Where a member stands with all their memberships, oldest first. Those that
 * follow one another count as a single stretch, so someone who renewed early is
 * told the last day of everything they have paid for. Day passes only matter on
 * their day, and to whoever has no membership running.
 */
export function standingFrom(periods: Period[], { byDay, dayPaid }: Days, today: Day): Standing {
  const live = periods.filter(([, end]) => end >= today);
  const [from, first] = live[0] ?? [];
  const covered = from !== undefined && from <= today;
  if (!covered && dayPaid) return { state: "paid", until: today, days: 0 };
  if (from === undefined) {
    if (byDay) return { state: "daily", until: null, days: 0 };
    const last = periods.at(-1);
    return standing(last?.[0] ?? null, last?.[1] ?? null, today);
  }
  let until = first;
  for (const [start, end] of live.slice(1)) {
    if (start > addDays(until, 1)) break;
    if (end > until) until = end;
  }
  return standing(from, until, today);
}
