import type { Metadata } from "next";
import Link from "next/link";
import { takeBackImport } from "@/admin/actions/import";
import { Form, Submit } from "@/admin/Form";
import { ImportForm } from "@/admin/ImportForm";
import { UnfoldRow } from "@/admin/Unfold";
import { dayOf, shortDay, timeOf } from "@/lib/dates";
import { isDayPass } from "@/lib/membership";
import { enterAsOwner } from "@/server/auth/session";
import { lastImport } from "@/server/gym/import";
import { listPlans, monthPlan } from "@/server/gym/plans";

export const metadata: Metadata = { title: "Importar clientes" };

const people = (n: number) => (n === 1 ? "1 cliente" : `${n.toLocaleString("en-US")} clientes`);
const isCount = (text?: string) => /^\d{1,6}$/.test(text ?? "");

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ quitados?: string; quedan?: string }> }) {
  const { sql } = await enterAsOwner();
  const { quitados, quedan } = await searchParams;
  const [plans, last] = await Promise.all([listPlans(sql, { active: true }), lastImport(sql)]);
  const months = plans.filter((plan) => !plan.joining && !isDayPass(plan));
  return (
    <>
      <Link className="back" href="/admin/clientes">
        Clientes
      </Link>
      <div className="head">
        <div>
          <h1>Importar clientes</h1>
          <p>No se guarda nada hasta que revises cómo quedó.</p>
        </div>
      </div>
      {isCount(quitados) && (
        <div className="notice" role="status">
          <strong>
            Importación deshecha: se quitaron {people(Number(quitados))}.{isCount(quedan) && quedan !== "0" && ` Se quedaron ${people(Number(quedan))} con movimientos propios.`}
          </strong>
        </div>
      )}
      <ImportForm plans={months.map(({ id, name }) => ({ id, name }))} usual={monthPlan(plans)?.id ?? months[0]?.id ?? null} />
      {last && (
        <section className="section">
          <h2 style={{ marginBottom: 12 }}>Última importación</h2>
          <ul className="rows">
            <li>
              <UnfoldRow
                label="Deshacer"
                about={`la importación de ${last.fileName}`}
                more={
                  last.untouched === 0 ? (
                    <p>Todos sus clientes ya tienen cobros, entradas o cambios hechos aquí, así que no hay nada que quitar.</p>
                  ) : (
                    <Form action={takeBackImport}>
                      <input type="hidden" name="id" value={last.id} />
                      <p>
                        Se {last.untouched === 1 ? "quita" : "quitan"} {people(last.untouched)}, con las entradas y los fondos que trajo la lista.
                        {last.untouched < last.members && ` Quienes ya tienen cobros, entradas o cambios hechos aquí se quedan.`}
                      </p>
                      <Submit className="btn danger" busy="Quitando…">
                        Quitar {people(last.untouched)}
                      </Submit>
                    </Form>
                  )
                }
              >
                <span>
                  <span className="name">{last.fileName}</span>
                  <span className="detail number">
                    {people(last.members)}, el {shortDay(dayOf(last.at))} a las {timeOf(last.at)}
                  </span>
                </span>
              </UnfoldRow>
            </li>
          </ul>
        </section>
      )}
    </>
  );
}
