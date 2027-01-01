"use client";

import { startTransition, useActionState, useId, useRef, useState, type FormEvent } from "react";
import { shortDay } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { showPhone } from "@/lib/phone";
import type { Plan } from "@/server/gym/plans";
import type { Remark } from "@/server/gym/sheet";
import { importMembers, type ImportReply, type Preview } from "./actions/import";
import { attempt } from "./attempt";

/** What the server takes in one go. The gym's own list weighs a tenth of this. */
const HEAVIEST = 4_000_000;

const count = (n: number) => n.toLocaleString("en-US");
const people = (n: number) => (n === 1 ? "1 cliente" : `${count(n)} clientes`);

/** Brings in the list the gym already keeps: choose the file, look it over, and only then save. */
export function ImportForm({ plans, usual }: { plans: Pick<Plan, "id" | "name">[]; usual: number | null }) {
  const [reply, send, pending] = useActionState<ImportReply, FormData>((previous, form) => attempt(() => importMembers(previous, form)), null);
  const [file, setFile] = useState<File | null>(null);
  const [list, setList] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);
  /** Whether something changed after the last look, which then says nothing about what is here now. */
  const [stale, setStale] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();

  const look = (data: FormData, from: File | null) => {
    if (from) data.set("file", from);
    else data.delete("file");
    setTrouble(null);
    setStale(false);
    startTransition(() => send(data));
  };

  /** The file is copied on choosing it: saving it again in Excel must not change what was looked over. */
  const choose = async (chosen: File | undefined) => {
    if (!chosen || !form.current) return;
    setList("");
    if (chosen.size > HEAVIEST) {
      setFile(null);
      setStale(true);
      return setTrouble("Ese archivo pesa demasiado. Deja solo la hoja con tu lista y prueba otra vez.");
    }
    const copy = new File([await chosen.arrayBuffer()], chosen.name);
    setFile(copy);
    look(new FormData(form.current), copy);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pending) look(new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter), file);
  };

  const preview = !stale && reply && "preview" in reply ? reply.preview : null;
  const error = trouble ?? (!stale && reply && "error" in reply ? reply.error : null);
  const ready = preview !== null && (preview.total > 0 || preview.phones.completed > 0);

  return (
    <form ref={form} className="form wide" action={send} onSubmit={submit}>
      <div className="field">
        <span className="group">
          <label className={file ? "btn plain" : "btn"}>
            {file ? "Elegir otro archivo" : "Elegir mi Excel"}
            <input
              type="file"
              name="file"
              className="sr-only"
              accept=".xlsx,.csv"
              // Emptied first, so choosing the same file again, once corrected, counts as a change.
              onClick={(event) => void (event.currentTarget.value = "")}
              onChange={(event) => void choose(event.currentTarget.files?.[0])}
              aria-describedby={`${id}-hint`}
            />
          </label>
          {file && <strong>{file.name}</strong>}
        </span>
        <p id={`${id}-hint`} className="hint" style={{ maxWidth: "72ch" }}>
          Tal como lo usas. Se leen el nombre, el teléfono, la tanda, cómo paga cada uno, su fecha de pago, lo que tiene en su fondo, tus notas y las asistencias.
        </p>
      </div>
      <details className="unfold">
        <summary>O pega la lista</summary>
        <div className="field">
          <label htmlFor={id}>Tu lista</label>
          <textarea
            id={id}
            name="list"
            rows={8}
            value={list}
            onChange={(event) => {
              setList(event.target.value);
              setFile(null);
              setStale(true);
            }}
            placeholder={"Ana Pérez\t809-555-0101\t15/01/2027"}
            spellCheck={false}
          />
          <p className="hint">Copia las filas en Excel y pégalas aquí. Si la primera fila tiene títulos, las columnas pueden ir en cualquier orden. Si no, van así: nombre, teléfono, fecha en que vence y plan.</p>
        </div>
      </details>
      {plans.length > 1 ? (
        <div className="field" style={{ maxWidth: 360 }}>
          <label htmlFor={`${id}-plan`}>Plan de quien paga por mes</label>
          <select id={`${id}-plan`} name="plan" defaultValue={usual ?? undefined} onChange={() => setStale(true)}>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        usual !== null && <input type="hidden" name="plan" value={usual} />
      )}

      <div role="status" aria-live="polite">
        {pending && !ready && <p>Leyendo…</p>}
        {error && <p className="wrong">{error}</p>}
        {preview && <Look preview={preview} />}
      </div>

      {ready && preview.phones.fresh + preview.phones.completed > 0 && (
        <div className="check">
          <input id={`${id}-ok`} type="checkbox" name="whatsapp" />
          <label htmlFor={`${id}-ok`}>Todos aceptaron recibir avisos por WhatsApp</label>
        </div>
      )}
      {ready ? (
        <div className="group">
          <button className="btn" name="go" value="1" disabled={pending}>
            {pending ? "Guardando…" : saying(preview)}
          </button>
        </div>
      ) : (
        (list.trim() || (file && stale)) && (
          <div className="group">
            <button className="btn" disabled={pending}>
              Revisar lista
            </button>
          </div>
        )
      )}
    </form>
  );
}

const phonesOf = (n: number) => (n === 1 ? "1 teléfono" : `${count(n)} teléfonos`);
const saying = ({ total, phones }: Preview) =>
  total === 0 ? `Guardar ${phonesOf(phones.completed)}` : `Importar ${people(total)}${phones.completed > 0 ? ` y ${phonesOf(phones.completed)}` : ""}`;

/** What will come in, so the owner can compare it with the list before saving. */
function Look({ preview: p }: { preview: Preview }) {
  const months = p.months.running + p.months.ended;
  const sums = [
    { name: "Clientes nuevos", value: count(p.total), detail: p.already > 0 && `${count(p.already)} ya ${p.already === 1 ? "estaba" : "estaban"}` },
    ...(p.phones.completed > 0 ? [{ name: "Teléfonos que faltaban", value: count(p.phones.completed), detail: "de quienes ya estaban" }] : []),
    ...(p.total > 0
      ? [
          { name: "Pagan por mes", value: count(months), detail: months > 0 && `${count(p.months.running)} al día, ${count(p.months.ended)} ${p.months.ended === 1 ? "vencido" : "vencidos"}` },
          { name: "Pagan por día", value: count(p.byDay) },
          { name: "Entradas", value: count(p.visits) },
          { name: "En sus fondos", value: pesos(p.fund.cents), detail: p.fund.people > 0 && `de ${people(p.fund.people)}` },
        ]
      : []),
  ];
  return (
    <div style={{ display: "grid", gap: 34 }}>
      <dl className="sums">
        {sums.map(({ name, value, detail }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
            {detail && <dd className="detail">{detail}</dd>}
          </div>
        ))}
      </dl>
      {p.already > 0 && (
        <p style={{ maxWidth: "72ch" }}>
          {p.total === 0 && "No hay nadie nuevo en la lista. "}
          Quienes ya estaban se quedan como están aquí, aunque el Excel diga otra cosa. Solo se completa el teléfono que les falte.
        </p>
      )}
      {p.total > p.phones.fresh && (
        <p style={{ maxWidth: "72ch" }}>
          {p.phones.fresh === 0 ? "La lista no trae teléfonos" : `${phonesOf(p.total - p.phones.fresh)} por conseguir`}. Recepción los irá pidiendo: aparece una casilla cada vez que entra alguien sin teléfono. También puedes añadirlos al Excel y subirlo otra vez.
        </p>
      )}
      <Remarks title="No van a entrar" remarks={p.problems} help="Corrígelos en tu Excel y súbelo otra vez cuando quieras: nadie entra dos veces." />
      <Remarks title="Para revisar" remarks={p.doubts} help="No impide guardarlos, pero compáralo con tu lista." />
      {p.sample.length > 0 && (
        <div>
          <h2 style={{ marginBottom: 10 }}>Así van a quedar</h2>
          <ul className="rows">
            {p.sample.map((r) => (
              <li key={r.line}>
                <div className="row">
                  <span>
                    <span className="name">{r.name}</span>
                    {r.phone && <span className="detail number">{showPhone(r.phone)}</span>}
                  </span>
                  <span className="end number">
                    <span>{r.until ? `Hasta el ${shortDay(r.until)}` : r.byDay ? "Paga por día" : "Sin plan"}</span>
                    {r.balance !== 0 && <span className="detail">{r.balance > 0 ? `${pesos(r.balance)} en su fondo` : `Debe ${pesos(-r.balance)}`}</span>}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {p.total > p.sample.length && (
            <p className="hint" style={{ marginTop: 10 }}>
              Y {people(p.total - p.sample.length)} más.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Remarks shown before asking for more. */
const FEW = 8;

function Remarks({ title, remarks, help }: { title: string; remarks: Remark[]; help: string }) {
  const [all, setAll] = useState(false);
  if (!remarks.length) return null;
  return (
    <div>
      <div className="section-head">
        <h2>{title}</h2>
        <span className="soft number">{count(remarks.length)}</span>
      </div>
      <p className="hint" style={{ marginBottom: 10 }}>
        {help}
      </p>
      <ul className="rows">
        {remarks.slice(0, all ? undefined : FEW).map((r, i) => (
          <li key={i}>
            <div className="row">
              <span>
                <span className="name">{r.name || "Sin nombre"}</span>
                <span className="detail">{r.why}</span>
              </span>
              <span className="soft number">Fila {r.line}</span>
            </div>
          </li>
        ))}
      </ul>
      {!all && remarks.length > FEW && (
        <button type="button" className="btn text" onClick={() => setAll(true)}>
          Ver los {count(remarks.length)}
        </button>
      )}
    </div>
  );
}
