import Link from "next/link";
import type { CSSProperties } from "react";
import { longDay, type Day } from "@/lib/dates";
import { pesos } from "@/lib/money";

export type Bar = { key: string; href: string; name: string; cents: number; chosen?: boolean };

/** Amounts of money side by side. Each one opens what it is made of. */
export function Bars({ bars }: { bars: Bar[] }) {
  const most = Math.max(1, ...bars.map((bar) => bar.cents));
  return (
    <div className="bars money">
      {bars.map(({ key, href, name, cents, chosen }) => (
        <Link key={key} href={href} prefetch={false} aria-current={chosen ? "true" : undefined}>
          <span>{name}</span>
          <span>{cents > 0 && <i style={{ "--share": cents / most } as CSSProperties} />}</span>
          <span>{pesos(cents)}</span>
        </Link>
      ))}
    </div>
  );
}

/** "mar 29" */
export const weekday = (day: Day) => `${longDay(day).slice(0, 3)} ${Number(day.slice(8))}`;
