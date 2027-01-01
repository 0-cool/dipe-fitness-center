import type { Metadata } from "next";
import Link from "next/link";
import { cancelSale, undoFreshSale } from "@/admin/actions/shop";
import { Bars, weekday } from "@/admin/Bars";
import { Counter } from "@/admin/Counter";
import { Field, Form, Submit } from "@/admin/Form";
import { periodFrom, type PeriodQuery } from "@/admin/period";
import { UnfoldRow } from "@/admin/Unfold";
import { addDays, addMonths, longDay, monthOf, timeOf, type Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { capital } from "@/lib/names";
import { enter } from "@/server/auth/session";
import { METHODS } from "@/server/gym/payments";
import { listProducts } from "@/server/gym/products";
import { articlesBetween, salesBetween, writtenBefore, type Article, type Sale } from "@/server/gym/sales";

export const metadata: Metadata = { title: "Ventas" };

const pieces = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "artículo" : "artículos"}`;
const month = (day: Day) => day.slice(0, 7);

export default async function Shop({ searchParams }: { searchParams: Promise<PeriodQuery> }) {
  const desk = await enter();
  const { sql, staff, today } = desk;
  const { owner, month: chosen, day, from, to } = periodFrom(await searchParams, desk);
  const now = !chosen && day === today;
  const [sales, articles, products, before] = await Promise.all([
    salesBetween(sql, staff, from, to),
    articlesBetween(sql, from, to),
    now ? listProducts(sql, { active: true }) : [],
    now ? writtenBefore(sql) : [],
  ]);
  const units = articles.reduce((sum, { units }) => sum + units, 0);
  const cents = articles.reduce((sum, { cents }) => sum + cents, 0);
  const onAccount = sales.reduce((sum, sale) => sum + (sale.voided || sale.memberId === null ? 0 : sale.totalCents), 0);

  const link = (href: string, label: string) => (
    <Link className="btn plain" href={href} prefetch={false}>
      {label}
    </Link>
  );

  return (
    <>
      {!now && !chosen && (
        <Link className="back" href={`/admin/ventas?mes=${month(day)}`} prefetch={false}>
          {capital(monthOf(day))}
        </Link>
      )}
      <div className="head">
        <div>
          <h1>Ventas</h1>
          <p className="number">
            {chosen ? capital(monthOf(chosen)) : now ? `${capital(longDay(day))}.` : `${capital(longDay(day))} de ${day.slice(0, 4)}`}
            {now && units > 0 && (
              <>
                {" "}
                {units === 1 ? "Va" : "Van"} <strong>{pieces(units)}</strong> y <strong>{pesos(cents)}</strong>
                {onAccount > 0 && `, ${pesos(onAccount)} a cuenta de clientes`}.
              </>
            )}
          </p>
        </div>
        {owner && (
          <div className="group">
            {now ? (
              <>
                {link("/admin/ventas/productos", "Productos")}
                {link(`/admin/ventas?mes=${month(today)}`, "Ver el mes")}
              </>
            ) : (
              <>
                {link("/admin/ventas", "Ver hoy")}
                {chosen ? link(`/admin/ventas?mes=${month(addMonths(chosen, -1))}`, "Mes anterior") : link(`/admin/ventas?dia=${addDays(day, -1)}`, "Día anterior")}
                {chosen ? month(chosen) < month(today) && link(`/admin/ventas?mes=${month(addMonths(chosen, 1))}`, "Mes siguiente") : link(`/admin/ventas?dia=${addDays(day, 1)}`, "Día siguiente")}
              </>
            )}
            {!now && sales.length > 0 && (
              <a className="btn text" href={`/admin/exportar/ventas?desde=${from}&hasta=${to}`} download>
                Descargar para Excel
              </a>
            )}
          </div>
        )}
      </div>

      {!now && (
        <dl className="sums" style={{ marginBottom: 34 }}>
          <div>
            <dt>Vendido</dt>
            <dd>{pesos(cents)}</dd>
          </div>
          <div>
            <dt>Artículos</dt>
            <dd>{units.toLocaleString("en-US")}</dd>
          </div>
          <div>
            <dt>Cobrado</dt>
            <dd>{pesos(cents - onAccount)}</dd>
          </div>
          <div>
            <dt>A cuenta de clientes</dt>
            <dd>{pesos(onAccount)}</dd>
          </div>
        </dl>
      )}

      {now && products.length === 0 && (
        <div className="empty" style={{ marginBottom: 34 }}>
          <p>
            {owner
              ? "Crea lo que siempre cuesta lo mismo, como el agua, y se venderá con un toque."
              : "Todavía no hay productos. El dueño los crea en esta sección. Mientras tanto, escribe lo que vendas."}
          </p>
          {owner && (
            <div className="group">
              <Link className="btn" href="/admin/ventas/productos">
                Crear productos
              </Link>
            </div>
          )}
        </div>
      )}

      <div className={now ? "shop" : "two"} style={{ marginTop: 0 }}>
        {chosen ? (
          <>
            <div>
              {articles.length === 0 && (
                <div className="empty">
                  <p>Ese mes no se vendió nada.</p>
                </div>
              )}
              <Articles title="Productos" articles={articles.filter(({ product }) => product)} />
              <Articles title="Ropa y otros" articles={articles.filter(({ product }) => !product)} />
            </div>
            <Days sales={sales} />
          </>
        ) : now ? (
          <>
            <Counter products={products} before={before} />
            <div>
              <Sales title="Ventas de hoy" none="Hoy todavía no se ha vendido nada." sales={sales} owner={owner} />
              <Articles title="Por artículo" articles={articles} />
            </div>
          </>
        ) : (
          <>
            <Sales title="Ventas" none="Ese día no se vendió nada." sales={sales} owner={owner} />
            <Articles title="Por artículo" articles={articles} />
          </>
        )}
      </div>
    </>
  );
}

function Articles({ title, articles }: { title: string; articles: Article[] }) {
  if (!articles.length) return null;
  return (
    <section>
      <h2 style={{ marginBottom: 12 }}>{title}</h2>
      <ul className="rows">
        {articles.map(({ name, units, cents }) => (
          <li key={name}>
            <div className="row">
              <span>
                <span className="name">{name}</span>
                <span className="detail number">{units === 1 ? "1 unidad" : `${units.toLocaleString("en-US")} unidades`}</span>
              </span>
              <span className="amount">{pesos(cents)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Days({ sales }: { sales: Sale[] }) {
  const days = new Map<Day, number>();
  for (const { day, totalCents, voided } of sales) if (!voided) days.set(day, (days.get(day) ?? 0) + totalCents);
  if (!days.size) return null;
  return (
    <section>
      <div className="section-head">
        <h2>Día por día</h2>
        <span className="soft">Elige un día para ver sus ventas</span>
      </div>
      <Bars bars={[...days].map(([day, cents]) => ({ key: day, href: `/admin/ventas?dia=${day}`, name: weekday(day), cents }))} />
    </section>
  );
}

function Sales({ title, none, sales, owner }: { title: string; none: string; sales: Sale[]; owner: boolean }) {
  return (
    <section>
      <h2 style={{ marginBottom: 12 }}>{title}</h2>
      {sales.length === 0 ? (
        <div className="empty">
          <p>{none}</p>
        </div>
      ) : (
        <ul className="rows">
          {sales.map((sale) => (
            <li key={sale.id}>
              <SaleRow sale={sale} owner={owner} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One sale. The owner may void it, and whoever has just made it may take it back. */
function SaleRow({ sale, owner }: { sale: Sale; owner: boolean }) {
  const { id, concept, totalCents, method, memberId, member, soldAt, soldBy, fresh, voided } = sale;
  const row = (
    <>
      <span>
        <span className="name">{concept}</span>
        <span className="detail number">
          {timeOf(soldAt)}{" "}
          {method ? (
            METHODS[method]
          ) : (
            <>
              A la cuenta de{" "}
              <Link className="link" href={`/admin/clientes/${memberId}`}>
                {member}
              </Link>
            </>
          )}
          . Vendió {soldBy}.
        </span>
        {voided && (
          <span className="detail">
            Anulada por {voided.by}: {voided.reason}.
          </span>
        )}
      </span>
      <span className="amount">{pesos(totalCents)}</span>
    </>
  );
  if (voided || (!owner && !fresh)) return <div className={`row${voided ? " gone" : ""}`}>{row}</div>;
  if (!owner)
    return (
      <div className="row unfolds">
        {row}
        <Form action={undoFreshSale} className="act">
          <input type="hidden" name="id" value={id} />
          <Submit className="btn text faint" busy="Deshaciendo…">
            Deshacer<span className="sr-only"> {concept}</span>
          </Submit>
        </Form>
      </div>
    );
  return (
    <UnfoldRow
      label="Anular"
      about={`${concept}, ${pesos(totalCents)}`}
      more={
        <Form action={cancelSale}>
          <input type="hidden" name="id" value={id} />
          <Field label="Motivo" name="reason" hint="Queda tachada, con tu nombre y el motivo." autoComplete="off" required />
          <Submit className="btn danger" busy="Anulando…">
            Anular
          </Submit>
        </Form>
      }
    >
      {row}
    </UnfoldRow>
  );
}
