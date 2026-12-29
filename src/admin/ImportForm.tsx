"use client";

import { startTransition, useActionState, useId, useState, type FormEvent } from "react";
import { shortDay } from "@/lib/dates";
import { showPhone } from "@/lib/phone";
import type { Plan } from "@/server/gym/plans";
import { importMembers, type ImportReply } from "./actions/import";

const SHOWN = 100;

/** Brings in the list the gym already keeps: paste, look it over, and only then save. */
export function ImportForm({ plans }: { plans: Pick<Plan, "id" | "name">[] }) {
  const [reply, send, pending] = useActionState<ImportReply, FormData>(importMembers, null);
  const [list, setList] = useState("");
  /** What was checked. If the list changes afterwards, it has to be checked again. */
  const [checked, setChecked] = useState("");
  const id = useId();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    setChecked(list);
    startTransition(() => send(data));
  };

  const check = reply && "check" in reply && checked === list ? reply.check : null;
  const error = reply && "error" in reply ? reply.error : null;
  const people = (n: number) => (n === 1 ? "1 cliente" : `${n.toLocaleString("en-US")} clientes`);

  return (
    <form className="form wide" action={send} onSubmit={submit}>
      <div className="field">
        <label htmlFor={id}>Tu lista</label>
        <textarea id={id} name="list" rows={9} value={list} onChange={(event) => setList(event.target.value)} placeholder={"Ana Pérez\t809-555-0101\t15/01/2027\tMensual"} spellCheck={false} required aria-describedby={`${id}-hint`} aria-invalid={error ? true : undefined} />
        <p id={`${id}-hint`} className="hint">
          Copia las filas desde Excel y pégalas aquí. Las columnas van en este orden: nombre, teléfono, fecha en que vence y plan. Si la primera fila tiene títulos, el orden no importa.
        </p>
      </div>
      <div className="pair" style={{ maxWidth: 760 }}>
        <div className="field">
          <label htmlFor={`${id}-plan`}>Plan de quien no lo diga</label>
          <select id={`${id}-plan`} name="plan" defaultValue={plans[0]?.id}>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </div>
        <div className="check" style={{ alignSelf: "end" }}>
          <input id={`${id}-ok`} type="checkbox" name="whatsapp" />
          <label htmlFor={`${id}-ok`}>Todos aceptaron recibir avisos por WhatsApp</label>
        </div>
      </div>

      <div role="status" aria-live="polite" style={{ display: "grid", gap: 26 }}>
        {error && <p className="wrong">{error}</p>}
        {check && (
          <>
            <p>
              <strong>{check.ready.length === 0 ? "No hay clientes nuevos en la lista." : `${people(check.ready.length)} para importar.`}</strong>
              {check.already > 0 && ` ${people(check.already)} ya ${check.already === 1 ? "estaba registrado" : "estaban registrados"}.`}
              {check.problems.length > 0 && ` ${check.problems.length === 1 ? "1 línea necesita" : `${check.problems.length} líneas necesitan`} arreglo.`}
            </p>
            {check.problems.length > 0 && (
              <div>
                <h2 style={{ marginBottom: 10 }}>Líneas por arreglar</h2>
                <ul className="rows">
                  {check.problems.slice(0, SHOWN).map((p) => (
                    <li key={p.line}>
                      <div className="row">
                        <span>
                          <span className="name">{p.name || "Sin nombre"}</span>
                          <span className="wrong" style={{ display: "block" }}>
                            {p.why}
                          </span>
                        </span>
                        <span className="soft number">Línea {p.line}</span>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="hint" style={{ marginTop: 10 }}>
                  Puedes importar los demás ahora, corregir estas en Excel y pegar la lista completa otra vez: nadie entra dos veces.
                </p>
              </div>
            )}
            {check.ready.length > 0 && (
              <div>
                <h2 style={{ marginBottom: 10 }}>Así van a quedar</h2>
                <ul className="rows">
                  {check.ready.slice(0, SHOWN).map((r) => (
                    <li key={r.line}>
                      <div className="row">
                        <span>
                          <span className="name">{r.name}</span>
                          <span className="detail number">{r.phone ? showPhone(r.phone) : "Sin teléfono"}</span>
                        </span>
                        <span className="end number">
                          {r.until && r.plan ? (
                            <>
                              <span>Hasta el {shortDay(r.until)}</span>
                              <span className="detail">{r.plan.name}</span>
                            </>
                          ) : (
                            <span className="soft">Sin membresía</span>
                          )}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                {check.ready.length > SHOWN && <p className="hint" style={{ marginTop: 10 }}>Y {people(check.ready.length - SHOWN)} más.</p>}
              </div>
            )}
          </>
        )}
      </div>

      <div className="group">
        {check && check.ready.length > 0 ? (
          <button className="btn" name="go" value="1" disabled={pending}>
            {pending ? "Importando…" : `Importar ${people(check.ready.length)}`}
          </button>
        ) : (
          <button className="btn" disabled={pending}>
            {pending ? "Revisando…" : "Revisar lista"}
          </button>
        )}
      </div>
    </form>
  );
}
