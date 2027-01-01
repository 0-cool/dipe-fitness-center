import { isDay, type Day } from "@/lib/dates";
import { toCents } from "@/lib/money";
import { toPhone } from "@/lib/phone";
import { Rule } from "@/server/gym/rule";

/** What is said when something the page fills in by itself is not there. */
export const broken = () => new Rule("Falta un dato. Recarga la página y prueba otra vez.");

export const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** Reads a form that anyone could have written by hand: nothing in it is trusted. */
export function read(form: FormData) {
  const raw = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  /** One line, with stray spaces removed. */
  const line = (name: string, max = 120) => raw(name).replace(/\s+/g, " ").slice(0, max);

  return {
    raw,
    line,
    optional: (name: string, max?: number) => line(name, max) || null,
    file(name: string): File | null {
      const value = form.get(name);
      return value instanceof File && value.size > 0 ? value : null;
    },
    /** Several lines, for notes. */
    long: (name: string, max = 1000) => raw(name).replace(/\r\n/g, "\n").slice(0, max) || null,
    flag: (name: string) => raw(name) !== "",
    id(name: string) {
      const value = Number(raw(name));
      if (!Number.isInteger(value) || value < 1 || value > 2 ** 31 - 1) throw broken();
      return value;
    },
    day(name: string): Day | null {
      const value = raw(name);
      if (value && !isDay(value)) throw new Rule("Revisa la fecha.", name);
      return value || null;
    },
    phone(name: string) {
      const value = raw(name);
      const phone = value ? toPhone(value) : null;
      if (value && !phone) throw new Rule("Escribe los 10 números del teléfono. Si es de otro país, empieza con + y su código.", name);
      return phone;
    },
    cents(name: string, { zero = false } = {}) {
      const cents = toCents(raw(name));
      if (cents === null || (cents === 0 && !zero)) throw new Rule("Escribe un monto, como 1500 o 1,500.50.", name);
      return cents;
    },
    one<T extends string>(name: string, options: readonly T[], message = "Elige una opción."): T {
      const value = raw(name) as T;
      if (!options.includes(value)) throw new Rule(message, name);
      return value;
    },
    uuid(name: string) {
      const value = raw(name);
      if (!isUuid(value)) throw broken();
      return value;
    },
  };
}
