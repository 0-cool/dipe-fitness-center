import type { Metadata } from "next";
import Link from "next/link";
import { StandingWords } from "@/admin/Standing";
import { showPhone } from "@/lib/phone";
import { enter } from "@/server/auth/session";
import { listMembers, PAGE, type Filter } from "@/server/gym/members";

export const metadata: Metadata = { title: "Clientes" };

const FILTERS: Record<string, { filter: Filter; name: string; nobody: string }> = {
  todos: { filter: "all", name: "Todos", nobody: "Todavía no hay clientes registrados." },
  "al-dia": { filter: "current", name: "Al día", nobody: "Nadie está al día ahora mismo." },
  "por-vencer": { filter: "soon", name: "Por vencer", nobody: "Nadie vence en los próximos días." },
  vencidos: { filter: "expired", name: "Vencidos", nobody: "Nadie tiene la membresía vencida." },
  "sin-plan": { filter: "none", name: "Sin membresía", nobody: "Todos han comprado algún plan." },
  deben: { filter: "owing", name: "Deben", nobody: "Nadie debe nada." },
};

type Query = { q?: string; ver?: string; pagina?: string; importados?: string };

export default async function Members({ searchParams }: { searchParams: Promise<Query> }) {
  const { sql, staff, today } = await enter();
  const query = await searchParams;
  const text = String(query.q ?? "").slice(0, 80);
  const chosen = Object.hasOwn(FILTERS, String(query.ver)) ? String(query.ver) : "todos";
  const page = Math.max(1, Math.trunc(Number(query.pagina)) || 1);
  const { rows, total } = await listMembers(sql, { text, filter: FILTERS[chosen].filter, page }, today);

  const link = (changes: Partial<Record<"q" | "ver" | "pagina", string>>) => {
    const all = { q: text, ver: chosen === "todos" ? "" : chosen, ...changes };
    const search = new URLSearchParams(Object.entries(all).filter(([, value]) => value));
    return `/admin/clientes${search.size ? `?${search}` : ""}`;
  };
  const last = Math.max(1, Math.ceil(total / PAGE));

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

      {/^\d+$/.test(query.importados ?? "") && (
        <div className="notice" role="status">
          <strong>{query.importados === "1" ? "Se importó 1 cliente." : `Se importaron ${query.importados} clientes.`}</strong>
        </div>
      )}

      <form className="search" role="search" action="/admin/clientes">
        {chosen !== "todos" && <input type="hidden" name="ver" value={chosen} />}
        <input key={text} type="search" name="q" defaultValue={text} placeholder="Nombre, teléfono o número" aria-label="Buscar clientes" autoComplete="off" />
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
          <p>{text ? `No hay nadie con «${text}»${chosen === "todos" ? "" : " en esta lista"}.` : FILTERS[chosen].nobody}</p>
          {text && (
            <div className="group">
              <Link className="btn plain" href={link({ q: "", ver: "" })}>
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
                  <span className="detail plan">{member.plan}</span>
                  <span className="state">
                    <StandingWords standing={member.standing} owed={member.owed} />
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
