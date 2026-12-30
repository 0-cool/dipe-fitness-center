import type { Metadata } from "next";
import { setPlanOnSale, storePlan } from "@/admin/actions/money";
import { Check, Field, Form, Select, Submit } from "@/admin/Form";
import { UnfoldRow } from "@/admin/Unfold";
import { lengthInWords } from "@/lib/membership";
import { pesos, toField } from "@/lib/money";
import { enterAsOwner } from "@/server/auth/session";
import { listPlans, type Plan } from "@/server/gym/plans";
import { plansOnSite } from "@/server/gym/prices";

export const metadata: Metadata = { title: "Planes" };

export default async function Plans() {
  const { sql } = await enterAsOwner();
  const plans = await listPlans(sql, { active: false });
  const onSite = new Set(plansOnSite(plans).map(({ plan }) => plan.id));
  return (
    <>
      <div className="head">
        <div>
          <h1>Planes</h1>
          <p>Lo que cambies vale para las próximas ventas. Lo ya vendido se queda como estaba.</p>
        </div>
      </div>
      <div className="two" style={{ marginTop: 0 }}>
        <section>
          {plans.length === 0 ? (
            <div className="empty">
              <p>Todavía no hay planes. Crea el primero, por ejemplo la mensualidad.</p>
            </div>
          ) : (
            <ul className="rows">
              {plans.map((plan) => (
                <li key={plan.id}>
                  <UnfoldRow
                    label="Cambiar"
                    about={`el plan ${plan.name}`}
                    more={
                      <>
                        <PlanForm plan={plan} />
                        <Form action={setPlanOnSale}>
                          <input type="hidden" name="id" value={plan.id} />
                          <input type="hidden" name="active" value={plan.active ? "no" : "yes"} />
                          <Submit className="btn text">{plan.active ? "Dejar de venderlo" : "Volver a venderlo"}</Submit>
                        </Form>
                      </>
                    }
                  >
                    <span>
                      <span className={plan.active ? "name" : "name soft"}>{plan.name}</span>
                      <span className="detail">
                        {[lengthInWords(plan), plan.joining && "Para quien se inscribe", onSite.has(plan.id) && "Su precio sale en la web", !plan.active && "Ya no se vende"].filter(Boolean).join(". ")}
                      </span>
                    </span>
                    <span className="amount">{pesos(plan.priceCents)}</span>
                  </UnfoldRow>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 style={{ marginBottom: 18 }}>Plan nuevo</h2>
          <PlanForm />
        </section>
      </div>
    </>
  );
}

function PlanForm({ plan }: { plan?: Plan }) {
  return (
    <Form action={storePlan} clear={!plan}>
      {plan && <input type="hidden" name="id" value={plan.id} />}
      <div className="pair">
        <Field label="Nombre" name="name" defaultValue={plan?.name} placeholder="Trimestral" autoComplete="off" required />
        <Field label="Precio en pesos" name="price" inputMode="decimal" defaultValue={plan && toField(plan.priceCents)} placeholder="2700" autoComplete="off" required />
      </div>
      <div className="pair">
        <Field label="Dura" name="count" type="number" inputMode="numeric" min={1} max={366} defaultValue={plan?.count ?? 1} required />
        <Select
          label="Se cuenta en"
          name="unit"
          defaultValue={plan?.unit ?? "month"}
          options={[
            { value: "month", label: "Meses" },
            { value: "week", label: "Semanas" },
            { value: "day", label: "Días" },
          ]}
        />
      </div>
      <Check label="Es para quien se inscribe" name="joining" defaultChecked={plan?.joining} hint="Se ofrece primero a los clientes nuevos, y de último a los demás." />
      <Submit className={plan ? "btn plain" : "btn"}>{plan ? "Guardar cambios" : "Crear plan"}</Submit>
    </Form>
  );
}
