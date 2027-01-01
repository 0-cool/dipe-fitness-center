import { addDays, addMonths, isDay } from "@/lib/dates";
import type { Desk } from "@/server/auth/session";

export type PeriodQuery = { dia?: string; mes?: string };

/** The days a page about money shows. The desk sees the day it is working: the past, and the months, are the owner's. */
export function periodFrom({ dia, mes }: PeriodQuery, { staff, today }: Desk) {
  const owner = staff.role === "owner";
  const month = owner && isDay(`${mes}-01`) ? `${mes}-01` : null;
  const day = owner && isDay(dia) && dia <= today ? dia : today;
  return { owner, month, day, from: month ?? day, to: month ? addDays(addMonths(month, 1), -1) : day };
}
