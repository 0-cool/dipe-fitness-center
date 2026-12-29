import type { Sql } from "./index";

type Run = (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>;

/** Turns a driver's query function into the sql`…` everything else uses. */
export const tag =
  (run: Run): Sql =>
  async <T extends object>(strings: TemplateStringsArray, ...values: unknown[]) =>
    (await run(strings.reduce((text, part, i) => `${text}${i ? `$${i}` : ""}${part}`, ""), values)).rows as T[];

/** PostgreSQL's own numbers for these types. Days stay as text, and counts and sums become plain numbers. */
export const DATE = 1082;
export const BIGINT = 20;
