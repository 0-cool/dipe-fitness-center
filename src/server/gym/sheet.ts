import { addDays, isDay, shortDay, type Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { almostSame, plain, properName, sentence, tidy } from "@/lib/names";
import { findPhone, toPhone } from "@/lib/phone";
import type { Shift } from "@/lib/shifts";
import { dayPlan, monthPlan, type Plan } from "./plans";

/** A cell as a spreadsheet gives it. */
export type Cell = string | number | boolean | Date | null;

/** Someone in the list, ready to become a client. */
export type Arrival = {
  /** The row, as Excel numbers it. */
  line: number;
  /** The number they had in the list. */
  number: number | null;
  name: string;
  phone: string | null;
  shift: Shift | null;
  byDay: boolean;
  until: Day | null;
  plan: Plan | null;
  balance: number;
  /** Where that balance comes from, to read it in their account. */
  concept: string;
  notes: string | null;
  visits: { day: Day; times: number }[];
};
export type Remark = { line: number; name: string; why: string; about?: "phone" };
export type Reading = {
  arrivals: Arrival[];
  /** Left out until someone fixes them in the list. */
  problems: Remark[];
  /** These come in, but deserve a look. */
  doubts: Remark[];
};

/** Splits pasted text or a CSV file: tabs, semicolons or commas, with quotes. */
export function cells(text: string): string[][] {
  const mark = text.includes("\t") ? "\t" : text.includes(";") ? ";" : ",";
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i];
      else quoted = false;
    } else if (c === '"' && row[row.length - 1] === "") quoted = true;
    else if (c === mark) row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  return rows.map((row) => row.map(tidy));
}

const HEADINGS = {
  number: /^(no|num|numero|#)$/,
  name: /^(nombres?|clientes?|miembros?|nombre y apellidos?|nombre completo)$/,
  surname: /^apellidos?$/,
  phone: /^((no|num|numero) de )?(telefonos?|tels?|celular(es)?|cel|movil|whatsapp|contacto)$/,
  shift: /^(tanda|turno)$/,
  kind: /^(m ?\/ ?d|modalidad)$/,
  until: /^(vence|vencimiento|fecha de vencimiento|fecha de pago|proximo pago|hasta|fecha fin|fin)$/,
  plan: /^(plan|membresia|mensualidad|tipo|tipo de membresia)$/,
  notes: /^(referencia|notas?|observacion(es)?|comentarios?)$/,
};
type Column = keyof typeof HEADINGS;
type Layout = { at: Partial<Record<Column, number>>; days: Map<number, Day>; first: number };

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Reads "15/1/2027", "15.01.27", "15-ene-27" or "15 de enero de 2027". `american` puts the month first. */
export function toDay(text: string, american = false): Day | null {
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const numbers = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  const words = plain(text).match(/^(\d{1,2})[\s-]+(?:de )?([a-z]+)\.?[\s-]+(?:de |del )?(\d{4}|\d{2})$/);
  let parts: [string, string, string];
  if (iso) parts = [iso[1], iso[2], iso[3]];
  else if (numbers) parts = american ? [numbers[3], numbers[1], numbers[2]] : [numbers[3], numbers[2], numbers[1]];
  else if (words) parts = [words[3], String(MONTHS.indexOf(words[2].slice(0, 3)) + 1), words[1]];
  else return null;
  const [year, month, date] = parts;
  const day = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, "0")}-${date.padStart(2, "0")}`;
  return isDay(day) ? day : null;
}

const textOf = (cell: Cell | undefined): string =>
  cell === null || cell === undefined || typeof cell === "boolean" ? "" : cell instanceof Date ? cell.toISOString().slice(0, 10) : tidy(String(cell));

const hasWords = (text: string) => /\p{L}{2}/u.test(text);

/** The column with the most cells that pass a test, or undefined when none does. */
function fullest(rows: Cell[][], taken: Set<number>, passes: (text: string) => boolean): number | undefined {
  const found = new Map<number, number>();
  for (const row of rows) row.forEach((cell, c) => !taken.has(c) && passes(textOf(cell)) && found.set(c, (found.get(c) ?? 0) + 1));
  return [...found].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Finds the row of headings and what each column holds. Without headings, the order asked for on the page. */
function layoutOf(rows: Cell[][]): Layout {
  let best: Layout = { at: { name: 0, phone: 1, until: 2, plan: 3 }, days: new Map(), first: 0 };
  let most = 0;
  for (const [r, row] of rows.slice(0, 10).entries()) {
    const at: Layout["at"] = {};
    const days: Layout["days"] = new Map();
    row.forEach((cell, c) => {
      const heading = plain(textOf(cell)).replace(/[.:]/g, "");
      const column = (Object.keys(HEADINGS) as Column[]).find((name) => HEADINGS[name].test(heading));
      const day = cell instanceof Date || /\d/.test(heading) ? toDay(textOf(cell)) : null;
      if (column) at[column] ??= c;
      else if (day) days.set(c, day);
    });
    const found = Object.keys(at).length;
    if (found > most && (at.name !== undefined || found > 1)) [best, most] = [{ at, days, first: r + 1 }, found];
  }
  if (most > 0) {
    // The gym's own list leaves the heading above the names blank: it is the column with the most words in it.
    // Phones added to it later may come with no heading either.
    const body = rows.slice(best.first);
    const taken = () => new Set([...Object.values(best.at), ...best.days.keys()]);
    best.at.name ??= fullest(body, taken(), hasWords) ?? 0;
    best.at.phone ??= fullest(body, taken(), (text) => findPhone(text) !== null);
  }
  return best;
}

/** 5/1/2027 is 5 January here, unless some other date in the list only makes sense with the month first. */
const monthFirst = (dates: string[]) => {
  const pairs = dates.map((d) => d.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}$/)).filter((m) => m !== null);
  return pairs.some((m) => Number(m[2]) > 12) && !pairs.some((m) => Number(m[1]) > 12);
};

/**
 * What the list says about someone's money. A bare number is pesos they left at
 * the desk, or owe when it is negative; under ten, it counts days already paid.
 * Anything else is a note, and is kept word for word.
 */
export function readAccount(text: string): { pesos: number; days: number; note: string | null } {
  const nothing = { pesos: 0, days: 0, note: null };
  const said = plain(text);
  if (!said) return nothing;
  if (/^-?\d+(\.\d+)?$/.test(said)) {
    const n = Number(said);
    // Nobody leaves a million at the desk: it is something else, and is kept as written.
    if (Math.abs(n) >= 1_000_000) return { ...nothing, note: sentence(text) };
    return Math.abs(n) < 10 && Number.isInteger(n) ? { ...nothing, days: Math.max(0, n) } : { ...nothing, pesos: n };
  }
  const fund = said.match(/^(?:tiene |fondo |pesos |en |e |de )*(\d+)(?: tiene| en| e| de| fondo| pesos)*$/);
  if (fund && /fondo|pesos/.test(said)) return { ...nothing, pesos: Number(fund[1]) };
  return { ...nothing, note: sentence(text) };
}

/** Whether two phones may belong to the same person: equal, or one of them unknown. */
export const samePerson = (one: string | null, other: string | null) => one === other || one === null || other === null;

const LATER = /cuando (asista|venga|llegue)/;
/** Someone who keeps coming long after their month ran out has a wrong year written down. */
const FORGOTTEN = 60;

/** Turns the rows of a spreadsheet into clients, saying which lines it cannot take and which look odd. */
export function readRows(rows: Cell[][], plans: Plan[], usual: Plan | null, today: Day): Reading {
  const { at, days, first } = layoutOf(rows);
  const read = (row: Cell[], column: Column) => (at[column] === undefined ? "" : textOf(row[at[column]]));
  const body = rows.slice(first).map((row, i) => ({ row, line: first + i + 1 }));
  const american = monthFirst(body.map(({ row }) => read(row, "until")));
  const month = usual ?? monthPlan(plans);
  const oneDay = dayPlan(plans)?.priceCents ?? 0;

  const arrivals: Arrival[] = [];
  const problems: Remark[] = [];
  const doubts: Remark[] = [];
  /** Everyone read so far, to notice whoever is written down twice. */
  const others: { plain: string; arrival: Arrival }[] = [];

  for (const { row, line } of body) {
    if (!row.some((cell) => textOf(cell))) continue;
    const name = properName(`${read(row, "name")} ${read(row, "surname")}`).slice(0, 80);
    const wrong = (why: string) => void problems.push({ line, name, why });
    const odd = (why: string, about?: Remark["about"]) => void doubts.push({ line, name, why, about });
    if (name.length < 3 || !hasWords(name)) {
      wrong("Falta el nombre.");
      continue;
    }

    // A phone alone in the column of notes and money is still a phone.
    const reference = read(row, "notes");
    const misplaced = read(row, "phone") || !/^[\d\s().+-]+$/.test(reference) ? null : toPhone(reference);
    const phoneText = misplaced ? "" : read(row, "phone");
    const phone = misplaced ?? findPhone(phoneText);

    // The same name with the same phone, or with one of the two phones missing, is the same person.
    const bare = plain(name);
    const before = others.find((other) => other.plain === bare && samePerson(other.arrival.phone, phone))?.arrival;
    if (before) {
      before.phone ??= phone;
      wrong("Está repetido en la lista.");
      continue;
    }

    const visits = [...days].flatMap(([column, day]) => {
      const times = Number(textOf(row[column]));
      return times >= 1 && times <= 5 && day <= today ? [{ day, times: Math.trunc(times) }] : [];
    });
    const last = visits.at(-1)?.day ?? null;

    // The due date is sometimes written one column to the left, where the kind of client goes.
    const kindText = plain(read(row, "kind"));
    const untilText = read(row, "until") || (toDay(kindText) ? kindText : "");
    let until = untilText ? toDay(untilText, american) : null;
    const byDay = !until && (/diario/.test(kindText) || /diario/.test(plain(untilText)));

    const account = readAccount(misplaced ? "" : reference);
    const notes = [account.note];
    let balance = account.pesos * 100 + account.days * oneDay;
    let concept = "Saldo de la lista anterior";
    if (untilText && !until && !/diario/.test(plain(untilText))) {
      const other = readAccount(untilText);
      if (LATER.test(plain(untilText)) && month) {
        balance += month.priceCents;
        concept = "Mensualidad pagada, para cuando venga";
        odd(`Ya pagó y empieza cuando venga: tendrá ${pesos(balance)} en su fondo.`);
      } else if (other.note !== null || at.kind === undefined) {
        wrong(`No se entiende la fecha «${untilText}».`);
        continue;
      } else if (balance === 0) balance = other.pesos * 100 + other.days * oneDay;
      else if (other.pesos || other.days) notes.push(`En la lista, junto a la fecha de pago, decía ${untilText}.`);
    }

    if (until && last && until < addDays(today, -FORGOTTEN) && last > addDays(until, FORGOTTEN)) {
      const said = until;
      const years = [3, 2, 1].map((n) => `${Number(said.slice(0, 4)) + n}${said.slice(4)}`);
      const likely = years.find((day) => isDay(day) && day <= addDays(today, 45) && day > addDays(last, -45));
      if (likely) {
        until = likely;
        odd(`Dice que vence el ${shortDay(said)}, pero vino el ${shortDay(last)}. Se tomó como ${shortDay(likely)}.`);
      }
    }
    if (until && (until < addDays(today, -3 * 366) || until > addDays(today, 3 * 366))) {
      wrong(`La fecha «${untilText}» está demasiado lejos.`);
      continue;
    }

    const planText = read(row, "plan");
    const plan = planText ? plans.find((p) => plain(p.name) === plain(planText)) : month;
    if (until && !plan) {
      wrong(planText ? `No hay un plan llamado «${planText}».` : "Falta el plan.");
      continue;
    }

    if (!phone && /\d/.test(phoneText)) odd(`No se entiende el teléfono «${phoneText}»: se queda sin él.`, "phone");
    if (balance < 0) odd(`Queda debiendo ${pesos(-balance)}.`);
    const twin = others.find((other) => almostSame(other.plain, bare))?.arrival;
    if (twin) odd(`Se parece a ${twin.name}, de la fila ${twin.line}. ¿Es la misma persona?`);

    const shift = read(row, "shift").toLowerCase();
    const number = Number(read(row, "number"));
    const arrival: Arrival = {
      line,
      number: Number.isInteger(number) && number > 0 && number < 1000 ? number : null,
      name,
      phone,
      shift: /^a/.test(shift) ? "am" : /^p/.test(shift) ? "pm" : null,
      byDay,
      until,
      plan: (until && plan) || null,
      balance: Math.round(balance),
      concept,
      notes: notes.filter(Boolean).join("\n") || null,
      visits,
    };
    arrivals.push(arrival);
    others.push({ plain: bare, arrival });
  }
  return { arrivals, problems, doubts };
}
