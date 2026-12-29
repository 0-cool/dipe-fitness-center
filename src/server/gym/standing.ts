import { addDays, type Day } from "@/lib/dates";
import { standing, type Standing } from "@/lib/membership";

/** One membership, from its first day to its last. */
export type Period = [startsOn: Day, endsOn: Day];

/**
 * Where a member stands with all their memberships, oldest first. Those that
 * follow one another count as a single stretch, so someone who renewed early is
 * told the last day of everything they have paid for.
 */
export function standingFrom(periods: Period[], today: Day): Standing {
  const live = periods.filter(([, end]) => end >= today);
  if (live.length === 0) {
    const last = periods.at(-1);
    return standing(last?.[0] ?? null, last?.[1] ?? null, today);
  }
  const [from, first] = live[0];
  let until = first;
  for (const [start, end] of live.slice(1)) {
    if (start > addDays(until, 1)) break;
    if (end > until) until = end;
  }
  return standing(from, until, today);
}
