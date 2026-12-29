import type { Metadata } from "next";
import Link from "next/link";
import { PickAndGo } from "@/admin/PickAndGo";
import { StandingWords } from "@/admin/Standing";
import { showPhone } from "@/lib/phone";
import { isShift, SHIFTS } from "@/lib/shifts";
import { enter } from "@/server/auth/session";
import { listMembers, PAGE, type Filter } from "@/server/gym/members";

export const metadata: Metadata = { title: "Clientes" };

const FILTERS: Record<string, { filter: Filter; name: string; nobody: string }> = {
  todos: { filter: "all", name: "Todos", nobody: "Todavía no hay clientes registrados." },
  "al-dia": { filter: "current", name: "Al día", nobody: "Nadie tiene la mensualidad al día ahora mismo." },
  "por-vencer": { filter: "soon", name: "Por vencer", nobody: "Nadie vence en los próximos días." },
  vencidos: { filter: "expired", name: "Vencidos", nobody: "Nadie tiene la mensualidad vencida." },
  "por-dia": { filter: "daily", name: "Por día", nobody: "Nadie paga por día." },
  "sin-plan": { filter: "none", name: "Sin plan", nobody: "Todos pagan por mes o por día." },
  fondo: { filter: "ahead", name: "Con fondo", nobody: "Nadie tiene dinero en su fondo." },
  deben: { filter: "owing", name: "Deben", nobody: "Nadie debe nada." },
};

/** A count that comes in the address, or 0 when it is missing or made up. */
const amount = (text?: string) => (/^\d{1,6}$/.test(text ?? "") ? Number(text) : 0);

type Query = { q?: string; ver?: string; tanda?: string; pagina?: string; importados?: string; telefonos?: string };

export default async function Members({ searchParams }: { searchParams: Promise<Query> }) {
  const { sql, staff, today } = await enter();
  const query = await searchParams;
  const text = String(query.q ?? "").slice(0, 80);
  const chosen = Object.hasOwn(FILTERS, String(query.ver)) ? String(query.ver) : "todos";
  const shift = isShift(query.tanda) ? query.tanda : null;
  const page = Math.max(1, Math.trunc(Number(query.pagina)) || 1);
  const { rows, total } = await listMembers(sql, { text, filter: FILTERS[chosen].filter, shift, page }, today);

  const link = (changes: Partial<Record<"q" | "ver" | "tanda" | "pagina", string>>) => {
    const all = { q: text, ver: chosen === "todos" ? "" : chosen, tanda: shift ?? "", ...changes };
    const search = new URLSearchParams(Object.entries(all).filter(([, value]) => value));
    return `/admin/clientes${search.size ? `?${search}` : ""}`;
  };
  const last = Math.max(1, Math.ceil(total / PAGE));
  const [imported, phones] = [amount(query.importados), amount(query.telefonos)];

  return (
    <>
      <div className="head">
        <h1>Clientes</h1>
        <div className="group">
          {staff.role === "owner" && (
            <>
              <Link className="btn text" href="/admin/clientes/importar">
                Importar lista
              </Link>
              <a className="btn text" href="/admin/exportar/clientes" download>
                Descargar para Excel
              </a>
            </>
          )}
          <Link className="btn" href="/admin/clientes/nuevo">
            Cliente nuevo
          </Link>
        </div>
      </div>

      {imported + phones > 0 && (
        <div className="notice" role="status">
          <strong>
            {[
              imported > 0 && (imported === 1 ? "Se importó 1 cliente." : `Se importaron ${imported.toLocaleString("en-US")} clientes.`),
              phones > 0 && (phones === 1 ? "Se completó 1 teléfono." : `Se completaron ${phones.toLocaleString("en-US")} teléfonos.`),
            ]
              .filter(Boolean)
              .join(" ")}
          </strong>
          {imported > 0 && (
            <Link className="btn text" href="/admin/clientes/importar">
              Deshacer
            </Link>
          )}
        </div>
      )}

      <form className="search" role="search" action="/admin/clientes">
        {chosen !== "todos" && <input type="hidden" name="ver" value={chosen} />}
        <input key={text} type="search" name="q" defaultValue={text} placeholder="Nombre, teléfono o número" aria-label="Buscar clientes" autoComplete="off" />
        <PickAndGo key={shift} name="tanda" defaultValue={shift ?? ""} aria-label="Tanda">
          <option value="">Las dos tandas</option>
          {Object.entries(SHIFTS).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </PickAndGo>
        <button className="btn plain">Buscar</button>
      </form>
      <nav className="filters" aria-label="Filtrar clientes">
        {Object.entries(FILTERS).map(([key, { name }]) => (
          <Link key={key} href={link({ ver: key === "todos" ? "" : key })} prefetch={false} aria-current={key === chosen ? "true" : undefined}>
            {name}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <div className="empty">
          <p>
            {text ? `No hay nadie con «${text}»${chosen === "todos" && !shift ? "" : " en esta lista"}.` : shift ? `Nadie de la tanda de la ${SHIFTS[shift].toLowerCase()} en esta lista.` : FILTERS[chosen].nobody}
          </p>
          {(text || shift) && (
            <div className="group">
              <Link className="btn plain" href="/admin/clientes">
                Ver a todos
              </Link>
            </div>
          )}
        </div>
      ) : (
        <>
          <ul className="rows">
            {rows.map((member) => (
              <li key={member.id}>
                <div className="row members">
                  <span className="soft number">{member.id}</span>
                  <Link className="name" href={`/admin/clientes/${member.id}`}>
                    {member.name}
                  </Link>
                  <span className="detail phone number">{member.phone && showPhone(member.phone)}</span>
                  <span className="detail shift">{member.shift && SHIFTS[member.shift]}</span>
                  <span className="state">
                    <StandingWords standing={member.standing} balance={member.balance} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className="pages">
            <span className="number">
              {total.toLocaleString("en-US")} {total === 1 ? "cliente" : "clientes"}
              {last > 1 && `, página ${page} de ${last}`}
            </span>
            {last > 1 && (
              <span className="group">
                {page > 1 && (
                  <Link className="btn text" href={link({ pagina: String(page - 1) })}>
                    Anterior
                  </Link>
                )}
                {page < last && (
                  <Link className="btn text" href={link({ pagina: String(page + 1) })}>
                    Siguiente
                  </Link>
                )}
              </span>
            )}
          </div>
        </>
      )}
    </>
  );
}
