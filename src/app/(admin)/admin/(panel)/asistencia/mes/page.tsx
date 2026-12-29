import type { Metadata } from "next";
import Link from "next/link";
import { MonthGrid } from "@/admin/MonthGrid";
import { PickAndGo } from "@/admin/PickAndGo";
import { addMonths, isDay, monthOf } from "@/lib/dates";
import { isShift, SHIFTS } from "@/lib/shifts";
import { enter } from "@/server/auth/session";
import { visitsInMonth } from "@/server/gym/check-ins";

export const metadata: Metadata = { title: "Asistencia del mes" };

type Query = { mes?: string; tanda?: string };

export default async function MonthOfAttendance({ searchParams }: { searchParams: Promise<Query> }) {
  const { sql, staff, today } = await enter();
  const query = await searchParams;
  const current = `${today.slice(0, 7)}-01`;
  const month = isDay(`${query.mes}-01`) && `${query.mes}-01` <= current ? `${query.mes}-01` : current;
  const shift = isShift(query.tanda) ? query.tanda : null;
  const rows = await visitsInMonth(sql, month, shift);
  const visits = rows.reduce((sum, row) => sum + row.days.length, 0);
  const link = (to: string) => `/admin/asistencia/mes?mes=${to.slice(0, 7)}${shift ? `&tanda=${shift}` : ""}`;

  return (
    <>
      <Link className="back" href="/admin/asistencia">
        Asistencia
      </Link>
      <div className="head">
        <div>
          <h1>{monthOf(month).replace(/^./, (letter) => letter.toUpperCase())}</h1>
          <p className="number">
            {visits.toLocaleString("en-US")} {visits === 1 ? "entrada" : "entradas"} de {rows.length.toLocaleString("en-US")} {rows.length === 1 ? "cliente" : "clientes"}.
          </p>
        </div>
        <div className="group">
          <Link className="btn plain" href={link(addMonths(month, -1))} prefetch={false}>
            Mes anterior
          </Link>
          {month < current && (
            <Link className="btn plain" href={link(addMonths(month, 1))} prefetch={false}>
              Mes siguiente
            </Link>
          )}
          <form className="pick" action="/admin/asistencia/mes">
            <input type="hidden" name="mes" value={month.slice(0, 7)} />
            <PickAndGo key={shift} name="tanda" defaultValue={shift ?? ""} aria-label="Tanda">
              <option value="">Las dos tandas</option>
              {Object.entries(SHIFTS).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </PickAndGo>
            <noscript>
              <button className="btn plain">Ver</button>
            </noscript>
          </form>
          {staff.role === "owner" && rows.length > 0 && (
            <a className="btn text" href={`/admin/exportar/asistencia?mes=${month.slice(0, 7)}`} download>
              Descargar para Excel
            </a>
          )}
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="empty">
          <p>{shift ? `Nadie de la tanda de la ${SHIFTS[shift].toLowerCase()} vino ese mes.` : "Ese mes no se marcó ninguna entrada."}</p>
        </div>
      ) : (
        <MonthGrid month={month} today={today} rows={rows.map(({ id, name, days }) => ({ id, name, days }))} />
      )}
    </>
  );
}
