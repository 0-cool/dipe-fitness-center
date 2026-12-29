import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { addDays, addMonths, isDay, longDay, monthOf, shortDay, timeOf, type Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { enter } from "@/server/auth/session";
import { daysOf, METHODS, monthlyTotals, parts, paymentsBetween, totals, type Method, type Part, type Payment } from "@/server/gym/payments";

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

      <div className="two" style={{ marginTop: 34 }}>
        {month ? <Days payments={payments} /> : <Payments payments={payments} today={day === today} />}
        <div>
          <Split title="Por concepto" parts={parts(payments, "concept")} />
          <Split title="Quién cobró" parts={parts(payments, "receivedBy")} />
          {owner && <Months months={months} chosen={month} />}
        </div>
      </div>
    </>
  );
}

function Payments({ payments, today }: { payments: Payment[]; today: boolean }) {
  const voided = payments.filter((p) => p.voided).length;
  return (
    <section>
      <div className="section-head">
        <h2>Pagos</h2>
        {payments.length > 0 && (
          <span className="soft number">
            {payments.length - voided}
            {voided > 0 && ` y ${voided === 1 ? "1 anulado" : `${voided} anulados`}`}
          </span>
        )}
      </div>
      {payments.length === 0 ? (
        <div className="empty">
          <p>{today ? "Hoy todavía no se ha cobrado nada." : "Ese día no se cobró nada."}</p>
        </div>
      ) : (
        <ul className="rows">
          {payments.map((p) => (
            <li key={p.id}>
              <div className={`row${p.voided ? " gone" : ""}`}>
                <span>
                  <Link className="name" href={`/admin/clientes/${p.memberId}`}>
                    {p.member}
                  </Link>
                  <span className="detail number">
                    {timeOf(p.paidAt)} {p.concept}, {METHODS[p.method].toLowerCase()}. Cobró {p.receivedBy}.{p.voided && ` Anulado: ${p.voided.reason}`}
                  </span>
                </span>
                <span className="amount">{pesos(p.amountCents)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Days({ payments }: { payments: Payment[] }) {
  const days = daysOf(payments);
  return (
    <section>
      <div className="section-head">
        <h2>Día por día</h2>
        <span className="soft">Elige un día para ver sus pagos</span>
      </div>
      {days.length === 0 ? (
        <div className="empty">
          <p>Ese mes no se cobró nada.</p>
        </div>
      ) : (
        <Bars bars={days.map(({ day, cents }) => ({ key: day, href: `/admin/caja?dia=${day}`, name: weekday(day), cents }))} />
      )}
    </section>
  );
}

function Months({ months, chosen }: { months: { month: Day; cents: number }[]; chosen: Day | null }) {
  return (
    <section>
      <div className="section-head">
        <h2>Ingresos por mes</h2>
        <span className="soft">Elige un mes para ver sus días</span>
      </div>
      <Bars bars={months.map(({ month, cents }) => ({ key: month, href: `/admin/caja?mes=${month.slice(0, 7)}`, name: shortMonth(month), cents, chosen: month === chosen }))} />
    </section>
  );
}

type Bar = { key: string; href: string; name: string; cents: number; chosen?: boolean };

function Bars({ bars }: { bars: Bar[] }) {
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

function Split({ title, parts }: { title: string; parts: Part[] }) {
  if (!parts.length) return null;
  return (
    <section>
      <h2 style={{ marginBottom: 12 }}>{title}</h2>
      <ul className="rows">
        {parts.map(({ name, count, cents }) => (
          <li key={name}>
            <div className="row">
              <span>
                <span className="name">{name}</span>
                <span className="detail number">{count === 1 ? "1 pago" : `${count.toLocaleString("en-US")} pagos`}</span>
              </span>
              <span className="amount">{pesos(cents)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "dic 2026" */
const shortMonth = (day: Day) => shortDay(day).split(" ").slice(1).join(" ");
/** "mar 29" */
const weekday = (day: Day) => `${longDay(day).slice(0, 3)} ${Number(day.slice(8))}`;
