/**
 * Calendar days, as "2026-12-29". A membership ends on a day, not at an
 * instant, so days are plain text here and never pass through a time zone.
 */
export type Day = string;

const ZONE = "America/Santo_Domingo";
const MS = 86_400_000;

const toUtc = (day: Day) => Date.parse(`${day}T00:00:00Z`);
const fromUtc = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);

/** The day it is at the gym, wherever the server is. */
export const today = (now = new Date()): Day => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(now);

export const isDay = (value: unknown): value is Day =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toUtc(value)) && fromUtc(toUtc(value)) === value;

export const addDays = (day: Day, days: number): Day => fromUtc(toUtc(day) + days * MS);

/** Days from one day to another. Negative when the second comes first. */
export const daysBetween = (from: Day, to: Day) => Math.round((toUtc(to) - toUtc(from)) / MS);

export const dayOfMonth = (day: Day) => Number(day.slice(8));

/**
 * The same day some months later. `anchor` is the day of the month to aim for:
 * someone who pays on the 31st is due on 28 February and again on 31 March.
 */
export function addMonths(day: Day, months: number, anchor = dayOfMonth(day)): Day {
  const [year, month] = day.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(anchor, last)));
}

/** Every day of a month, given any day in it. */
export function daysInMonth(day: Day): Day[] {
  const first = `${day.slice(0, 7)}-01`;
  return Array.from({ length: daysBetween(first, addMonths(first, 1)) }, (_, i) => addDays(first, i));
}

/** Someone born on 29 February has it on the 28th in ordinary years. */
export function isBirthday(born: Day, day: Day): boolean {
  const [, month, date] = born.split("-");
  const thisYear = `${day.slice(0, 4)}-${month}-${date}`;
  return (isDay(thisYear) ? thisYear : `${day.slice(0, 4)}-02-28`) === day;
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", ...options });
  return (day: Day) => formatter.format(toUtc(day)).replace(/\./g, "").replace(" de ", " ").replace(" de ", " ");
};

/** "29 dic 2026" */
export const shortDay = format({ day: "numeric", month: "short", year: "numeric" });
/** "29 dic" */
export const dayAndMonth = format({ day: "numeric", month: "short" });

/** "29 dic", or with its year when it is not this one. */
export const briefDay = (day: Day, today: Day) => (day.slice(0, 4) === today.slice(0, 4) ? dayAndMonth(day) : shortDay(day));

/** "27 nov al 27 dic 2026", or with both years when they differ. */
export const span = (from: Day, to: Day) => `${from.slice(0, 4) === to.slice(0, 4) ? dayAndMonth(from) : shortDay(from)} al ${shortDay(to)}`;

const longFormatter = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
/** "martes, 29 de diciembre" */
export const longDay = (day: Day) => longFormatter.format(toUtc(day));

const monthFormatter = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", month: "long", year: "numeric" });
/** "diciembre de 2026" */
export const monthOf = (day: Day) => monthFormatter.format(toUtc(day));

const timeFormatter = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit", hour12: true });
/** "6:05 a.m." */
export const timeOf = (moment: Date) => timeFormatter.format(moment).replace(/\s?AM$/, " a.m.").replace(/\s?PM$/, " p.m.");

/** The day a moment falls on at the gym. */
export const dayOf = (moment: Date): Day => today(moment);
