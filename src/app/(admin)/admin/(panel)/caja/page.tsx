import type { Metadata } from "next";
import Link from "next/link";
import { addDays, addMonths, isDay, longDay, monthOf, shortDay, timeOf, type Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { enter } from "@/server/auth/session";
import { METHODS, monthlyTotals, paymentsBetween, totals, type Method, type Payment } from "@/server/gym/payments";

export const metadata: Metadata = { title: "Caja" };

type Query = { dia?: string; mes?: string };

export default async function Till({ searchParams }: { searchParams: Promise<Query> }) {
  const { sql, staff, today } = await enter();
  const query = await searchParams;
  // The desk sees the day it is working. The past, and the months, are the owner's.
  const owner = staff.role === "owner";
  const month = owner && isDay(`${query.mes}-01`) ? `${query.mes}-01` : null;
  const day = owner && isDay(query.dia) && query.dia <= today ? query.dia : today;
  const from = month ?? day;
  const to = month ? addDays(addMonths(month, 1), -1) : day;

  const [payments, months] = await Promise.all([paymentsBetween(sql, from, to), owner ? monthlyTotals(sql, today) : []]);
  const sums = totals(payments);
  const most = Math.max(1, ...months.map((m) => m.cents));

  return (
    <>
      <div className="head">
        <div>
          <h1>Caja</h1>
          <p>{month ? capital(monthOf(month)) : day === today ? `Hoy, ${longDay(day)}` : `${capital(longDay(day))} de ${day.slice(0, 4)}`}</p>
        </div>
        {owner && (
          <div className="group">
            {month ? (
              <Link className="btn plain" href="/admin/caja">
                Ver hoy
              </Link>
            ) : (
              <>
                <Link className="btn plain" href={`/admin/caja?dia=${addDays(day, -1)}`} prefetch={false}>
                  Día anterior
                </Link>
                {day < today && (
                  <Link className="btn plain" href={`/admin/caja?dia=${addDays(day, 1)}`} prefetch={false}>
                    Día siguiente
                  </Link>
                )}
              </>
            )}
            {payments.length > 0 && (
              <a className="btn text" href={`/admin/exportar/pagos?desde=${from}&hasta=${to}`} download>
                Descargar para Excel
              </a>
            )}
          </div>
        )}
      </div>

      <dl className="sums">
        <div>
          <dt>Total</dt>
          <dd>{pesos(sums.all)}</dd>
        </div>
        {(Object.keys(METHODS) as Method[]).map((method) => (
          <div key={method}>
            <dt>{METHODS[method]}</dt>
            <dd>{pesos(sums[method])}</dd>
          </div>
        ))}
      </dl>

      <section className="section" style={{ marginTop: 34 }}>
        <div className="section-head">
          <h2>Pagos</h2>
          {payments.length > 0 && <span className="soft number">{payments.length}</span>}
        </div>
        {payments.length === 0 ? (
          <div className="empty">
            <p>{month ? "No hubo pagos este mes." : day === today ? "Hoy todavía no se ha cobrado nada." : "Ese día no se cobró nada."}</p>
          </div>
        ) : (
          <ul className="rows">
            {payments.map((p) => (
              <Row key={p.id} payment={p} dated={month !== null} />
            ))}
          </ul>
        )}
      </section>

      {owner && (
        <section className="section">
          <div className="section-head">
            <h2>Ingresos por mes</h2>
            <span className="soft">Elige un mes para ver sus pagos</span>
          </div>
          <div className="bars money">
            {months.map(({ month: m, cents }) => (
              <Link key={m} href={`/admin/caja?mes=${m.slice(0, 7)}`} prefetch={false} aria-current={m === month ? "true" : undefined}>
                <span>{shortMonth(m)}</span>
                <span>{cents > 0 && <i style={{ "--share": cents / most } as React.CSSProperties} />}</span>
                <span>{pesos(cents)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Row({ payment: p, dated }: { payment: Payment; dated: boolean }) {
  return (
    <li>
      <div className={`row${p.voided ? " gone" : ""}`}>
        <span>
          <Link className="name" href={`/admin/clientes/${p.memberId}`}>
            {p.member}
          </Link>
          <span className="detail number">
            {dated ? shortDay(p.day) : timeOf(p.paidAt)}, {p.plan}, {METHODS[p.method].toLowerCase()}. Cobró {p.receivedBy}.{p.voided && ` Anulado: ${p.voided.reason}`}
          </span>
        </span>
        <span className="amount">{pesos(p.amountCents)}</span>
      </div>
    </li>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "dic 2026" */
const shortMonth = (day: Day) => shortDay(day).split(" ").slice(1).join(" ");
