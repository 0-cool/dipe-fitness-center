import { addDays, addMonths, dayOfMonth, daysBetween, type Day } from "./dates";

export type Unit = "day" | "week" | "month";
export type Length = { unit: Unit; count: number };

/** Days before the end when a membership starts to count as "about to end". */
export const SOON = 5;

/**
 * Last day a membership is good for. Weeks and months end on the same weekday or
 * day of the month they began, which is the day the next payment is due, and the
 * member can still train that day. Day passes last exactly the days bought.
 */
export function lastDay(start: Day, { unit, count }: Length, anchor = dayOfMonth(start)): Day {
  if (unit === "month") return addMonths(start, count, anchor);
  return addDays(start, unit === "week" ? count * 7 : count - 1);
}

/** One day at a time: paid on arrival, and over when the gym closes. */
export const isDayPass = ({ unit, count }: Length) => unit === "day" && count === 1;

/** What someone has already paid for: where it ends, and how a renewal should follow it. */
export type Run = { endsOn: Day; unit: Unit; anchor: number };

/**
 * The first day of a membership that follows another. By weeks or months it is
 * the due day itself; by days it is the day after, since the last one is used up.
 */
export const renewsOn = ({ endsOn, unit }: Pick<Run, "endsOn" | "unit">): Day => (unit === "day" ? addDays(endsOn, 1) : endsOn);

/** Renewing early never loses days; renewing late starts today. */
export const nextStart = (previous: Run | null, today: Day): Day => (previous && previous.endsOn >= today ? renewsOn(previous) : today);

/**
 * A run of monthly memberships keeps its original day of the month, so paying on
 * 28 February does not move a member from the 31st to the 28th for good.
 * The anchor is the day of the month the next membership should aim for.
 */
export const anchorFor = (start: Day, previous: Run | null) => (previous && renewsOn(previous) === start ? previous.anchor : dayOfMonth(start));

/** What to pass on to the renewal. Only monthly plans have a day of the month to keep. */
export const anchorAfter = (unit: Unit, anchor: number, endsOn: Day) => (unit === "month" ? anchor : dayOfMonth(renewsOn({ endsOn, unit })));

/**
 * "paid" has a pass for today only; "daily" pays by the day and has none yet.
 * The rest are about memberships that run for weeks or months.
 */
export type State = "active" | "soon" | "today" | "paid" | "daily" | "expired" | "upcoming" | "none";
export type Standing = { state: State; until: Day | null; days: number };

/**
 * Where a member stands today. `from` and `until` are the first day of the
 * membership that covers today, or of the next one, and the last day paid for.
 */
export function standing(from: Day | null, until: Day | null, today: Day, soon = SOON): Standing {
  if (!until || !from) return { state: "none", until: null, days: 0 };
  if (from > today) return { state: "upcoming", until, days: daysBetween(today, from) };
  const days = daysBetween(today, until);
  if (days < 0) return { state: "expired", until, days: -days };
  return { state: days === 0 ? "today" : days <= soon ? "soon" : "active", until, days };
}

export const mayTrain = ({ state }: Pick<Standing, "state">) => state === "active" || state === "soon" || state === "today" || state === "paid";

const days = (n: number) => (n === 1 ? "1 día" : `${n} días`);

/** The standing in words, as the front desk would say it. */
export function inWords({ state, days: n }: Standing): string {
  switch (state) {
    case "active":
      return n === 1 ? "Le queda 1 día" : `Le quedan ${n} días`;
    case "soon":
      return n === 1 ? "Vence mañana" : `Vence en ${n} días`;
    case "today":
      return "Vence hoy";
    case "expired":
      return n === 1 ? "Venció ayer" : `Vencida hace ${days(n)}`;
    case "upcoming":
      return n === 1 ? "Empieza mañana" : `Empieza en ${days(n)}`;
    case "paid":
      return "Tiene pase para hoy";
    case "daily":
      return "Paga por día";
    case "none":
      return "Sin plan";
  }
}

/** Each unit's name, for one and for many. */
export const UNITS: Record<Unit, [string, string]> = { day: ["día", "días"], week: ["semana", "semanas"], month: ["mes", "meses"] };

/** "1 mes", "15 días" */
export const lengthInWords = ({ unit, count }: Length) => `${count} ${UNITS[unit][count === 1 ? 0 : 1]}`;
