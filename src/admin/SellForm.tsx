"use client";

import Link from "next/link";
import { useState } from "react";
import { shortDay, span, type Day } from "@/lib/dates";
import { anchorFor, isDayPass, lastDay, lengthInWords, nextStart, type Run } from "@/lib/membership";
import { pesos, toCents, toField } from "@/lib/money";
import type { Plan } from "@/server/gym/plans";
import { sellPlan } from "./actions/money";
import { Check, Choices, Field, Form, Submit } from "./Form";
import { Method, RequestId } from "./PayFields";

type Props = {
  memberId: number;
  plans: Plan[];
  /** The plan to have ready, or null to let them choose. */
  first: number | null;
  /** What they have running, which a month follows on from. */
  previous: Run | null;
  balance: number;
  today: Day;
  owner: boolean;
  /** Whether they have not come in yet, so the entry can be marked at once. */
  mayEnter: boolean;
};

/** "Quedan RD$50 en su fondo", "Queda debiendo RD$100", or nothing when the account ends at zero. */
const after = (cents: number) => (cents > 0 ? `Quedan ${pesos(cents)} en su fondo.` : cents < 0 ? `Queda debiendo ${pesos(-cents)}.` : "");

export function SellForm({ memberId, plans, first, previous, balance, today, owner, mayEnter }: Props) {
  const [planId, setPlanId] = useState(String(first ?? (plans.length === 1 ? plans[0].id : "")));
  const [how, setHow] = useState("exact");
  const [amount, setAmount] = useState("");
  /** null while they are left as the plan says. */
  const [start, setStart] = useState<Day | null>(null);
  const [price, setPrice] = useState<string | null>(null);

  const plan = plans.find((p) => String(p.id) === planId);
  const usualStart = plan && isDayPass(plan) ? today : nextStart(previous, today);
  const from = start ?? usualStart;
  const cents = plan ? (price === null ? plan.priceCents : (toCents(price) ?? plan.priceCents)) : 0;
  const ends = plan && from ? lastDay(from, plan, anchorFor(from, previous)) : null;
  const follows = plan && !isDayPass(plan) && previous !== null && previous.endsOn >= today && from === usualStart;

  /** What is missing once the account is counted. */
  const exact = Math.max(0, cents - balance);
  const receives = how === "exact" ? exact : how === "other" ? (toCents(amount) ?? 0) : 0;
  const paysNothing = plan !== undefined && exact === 0;

  const choose = (id: string) => {
    setPlanId(id);
    setPrice(null);
    setStart(null);
  };

  return (
    <Form action={sellPlan}>
      <input type="hidden" name="memberId" value={memberId} />
      <RequestId />
      <Choices
        label="Plan"
        name="planId"
        value={planId}
        onPick={choose}
        width="200px"
        options={plans.map((p) => ({ value: String(p.id), label: p.name, detail: `${pesos(p.priceCents)}, ${lengthInWords(p)}` }))}
      />

      {plan && (
        <>
          <details className="unfold">
            <summary>{owner ? "Cambiar fecha de inicio o precio" : "Cambiar fecha de inicio"}</summary>
            <div className="pair" style={{ paddingTop: 6 }}>
              <Field label="Empieza el" name="startsOn" type="date" value={from} onChange={(event) => setStart(event.target.value)} required />
              {owner && <Field label="Precio" name="price" inputMode="decimal" value={price ?? toField(plan.priceCents)} onChange={(event) => setPrice(event.target.value)} autoComplete="off" />}
            </div>
          </details>

          {paysNothing ? (
            <input type="hidden" name="how" value="later" />
          ) : (
            <>
              <Choices
                label="Pago"
                name="how"
                value={how}
                onPick={setHow}
                options={[
                  { value: "exact", label: "Paga completo", detail: pesos(exact) },
                  { value: "other", label: "Otra cantidad", detail: "Más o menos" },
                  { value: "later", label: "Paga después", detail: "Queda debiendo" },
                ]}
              />
              {how === "other" && (
                <Field
                  label="Cuánto entrega"
                  name="amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  hint="Si entrega de más y no se le devuelve, queda en su fondo."
                  placeholder="1000"
                  autoComplete="off"
                  required
                  autoFocus
                />
              )}
              {how !== "later" && <Method />}
            </>
          )}

          <div className="total" aria-live="polite">
            {ends && <strong className="number">{isDayPass(plan) ? (from === today ? "Solo por hoy" : `Solo el ${shortDay(from)}`) : `Del ${span(from, ends)}`}</strong>}
            <span className="soft">
              {[
                follows && "Empieza cuando termina lo que ya tiene pagado, así no pierde días.",
                balance > 0 && `Usa ${pesos(Math.min(balance, cents))} de su fondo.`,
                balance < 0 && how === "exact" && `Incluye ${pesos(-balance)} que debía.`,
                (paysNothing || how !== "other" || receives > 0) && after(balance + receives - cents),
              ]
                .filter(Boolean)
                .join(" ")}
            </span>
          </div>
          {mayEnter && from <= today && <Check key={plan.id} label="Marcar también su entrada" name="enter" defaultChecked />}
        </>
      )}
      <Submit
        busy="Guardando…"
        more={
          <Link className="btn text" href={`/admin/clientes/${memberId}`}>
            Cancelar
          </Link>
        }
      >
        {paysNothing ? "Usar su fondo" : receives > 0 ? `Cobrar ${pesos(receives)}` : how === "other" ? "Cobrar" : how === "later" ? "Vender sin cobrar" : "Vender"}
      </Submit>
    </Form>
  );
}
