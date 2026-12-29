"use client";

import Link from "next/link";
import { dayOfMonth, daysInMonth, longDay, type Day } from "@/lib/dates";
import type { MonthOfVisits } from "@/server/gym/check-ins";

type Row = Pick<MonthOfVisits, "id" | "name" | "days">;

/**
 * The month as the gym used to keep it in Excel: a line per client, a column per
 * day and a 1 on each visit. It is drawn in the browser so that only names and
 * days travel there, not the twelve thousand cells they make.
 */
export function MonthGrid({ month, today, rows }: { month: Day; today: Day; rows: Row[] }) {
  const days = daysInMonth(month).map((day) => ({ day, n: dayOfMonth(day), weekday: longDay(day) }));
  const totals = new Map<number, number>();
  for (const row of rows) for (const n of row.days) totals.set(n, (totals.get(n) ?? 0) + 1);
  /** The first of a week, to set each one apart. */
  const monday = (weekday: string) => (weekday.startsWith("lunes") ? "" : undefined);

  return (
    <div className="month">
      <table>
        <thead>
          <tr>
            <th scope="col">Cliente</th>
            {days.map(({ day, n, weekday }) => (
              <th key={n} scope="col" data-monday={monday(weekday)} aria-current={day === today ? "date" : undefined}>
                <abbr title={weekday}>{weekday.charAt(0).toUpperCase()}</abbr>
                {n}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
          <tr>
            <th scope="row">Entradas por día</th>
            {days.map(({ n, weekday }) => (
              <td key={n} data-monday={monday(weekday)}>
                {totals.get(n)}
              </td>
            ))}
            <td>{rows.reduce((sum, row) => sum + row.days.length, 0)}</td>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const times = new Map<number, number>();
            for (const n of row.days) times.set(n, (times.get(n) ?? 0) + 1);
            return (
              <tr key={row.id}>
                <th scope="row">
                  <Link href={`/admin/clientes/${row.id}`} prefetch={false}>
                    {row.name}
                  </Link>
                </th>
                {days.map(({ n, weekday }) => (
                  <td key={n} data-monday={monday(weekday)}>
                    {times.get(n)}
                  </td>
                ))}
                <td>{row.days.length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
