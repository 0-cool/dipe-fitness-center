import { addDays, dayAndMonth, daysBetween, longDay, type Day } from "@/lib/dates";

export const WEEKS = 16;

const ago = (days: number) => (days === 0 ? "hoy" : days === 1 ? "ayer" : `hace ${days} días`);

/** The days a client came: one column per week, Monday on top. */
export function Visits({ days, today, last }: { days: Day[]; today: Day; last: Day | null }) {
  if (!last)
    return (
      <div className="empty">
        <p>Todavía no ha marcado ninguna entrada.</p>
      </div>
    );
  const came = new Set(days);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday is 0
  const first = addDays(today, -weekday - 7 * (WEEKS - 1));
  const month = days.filter((day) => daysBetween(day, today) < 30).length;
  return (
    <>
      <p style={{ marginBottom: 14 }}>
        {month === 0 ? "No ha venido" : <strong>{month === 1 ? "1 día" : `${month} días`}</strong>} en el último mes. Vino por última vez {ago(daysBetween(last, today))}.
      </p>
      <div className="visits" role="img" aria-label={`Días que vino desde el ${dayAndMonth(first)}`}>
        {Array.from({ length: WEEKS * 7 }, (_, i) => {
          const day = addDays(first, i);
          return <i key={day} title={`${longDay(day)}${came.has(day) ? ": vino" : ""}`} data-came={came.has(day) || undefined} data-later={day > today || undefined} />;
        })}
      </div>
      <p className="hint" style={{ marginTop: 10 }}>
        Cada columna es una semana, de lunes a domingo. La última es esta.
      </p>
    </>
  );
}
