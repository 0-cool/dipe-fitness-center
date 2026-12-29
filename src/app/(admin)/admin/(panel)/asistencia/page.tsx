import type { Metadata } from "next";
import Link from "next/link";
import { VisitRow } from "@/admin/VisitRow";
import { addDays, isDay, longDay } from "@/lib/dates";
import { enter } from "@/server/auth/session";
import { visitsByHour, visitsOn } from "@/server/gym/check-ins";

export const metadata: Metadata = { title: "Asistencia" };

const DAYS = 30;
const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "a.m." : "p.m."}`;

export default async function Attendance({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const { sql, today } = await enter();
  const { dia } = await searchParams;
  const day = isDay(dia) && dia <= today ? dia : today;
  const [visits, hours] = await Promise.all([visitsOn(sql, day, 2000), visitsByHour(sql, addDays(today, -DAYS), today)]);
  const busiest = Math.max(1, ...hours.map((h) => h.visits));

  return (
    <>
      <Link className="back" href="/admin">
        Recepción
      </Link>
      <div className="head">
        <div>
          <h1>Asistencia</h1>
          <p className="number">
            {day === today ? "Hoy, " : ""}
            {longDay(day)}
            {day !== today && ` de ${day.slice(0, 4)}`}. {visits.length === 1 ? "1 entrada" : `${visits.length} entradas`}.
          </p>
        </div>
        <div className="group">
          <Link className="btn text" href={`/admin/asistencia/mes?mes=${day.slice(0, 7)}`} prefetch={false}>
            Ver el mes completo
          </Link>
          <Link className="btn plain" href={`/admin/asistencia?dia=${addDays(day, -1)}`} prefetch={false}>
            Día anterior
          </Link>
          {day < today && (
            <Link className="btn plain" href={`/admin/asistencia?dia=${addDays(day, 1)}`} prefetch={false}>
              Día siguiente
            </Link>
          )}
        </div>
      </div>
      <div className="two" style={{ marginTop: 0 }}>
        <section>
          {visits.length === 0 ? (
            <div className="empty">
              <p>{day === today ? "Todavía no ha entrado nadie." : "Ese día no entró nadie."}</p>
            </div>
          ) : (
            <ul className="rows">
              {visits.map((visit) => (
                <VisitRow key={visit.id} visit={visit} undo={day === today} />
              ))}
            </ul>
          )}
        </section>
        {hours.length > 0 && (
          <section>
            <div className="section-head">
              <h2>A qué hora viene la gente</h2>
              <span className="soft">Entradas en los últimos {DAYS} días</span>
            </div>
            <div className="bars" role="list">
              {hours.map((h) => (
                <div key={h.hour} role="listitem">
                  <span>{hour(h.hour)}</span>
                  <span>{h.visits > 0 && <i style={{ "--share": h.visits / busiest } as React.CSSProperties} />}</span>
                  <span>{h.visits}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
