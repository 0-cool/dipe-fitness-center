"use client";

import Link from "next/link";
import { useState } from "react";
import { span, type Day } from "@/lib/dates";
import { anchorFor, lastDay, lengthInWords, nextStart, type Run } from "@/lib/membership";
import { pesos, toCents, toField } from "@/lib/money";
import type { Plan } from "@/server/gym/plans";
import { payDebt, sellPlan } from "./actions/money";
import { Choices, Field, Form, Submit } from "./Form";

/**
 * Names one attempt at charging, so sending it twice, or again after an error,
 * counts once. It is made in the browser, on arrival: coming back with the Back
 * button is a new attempt.
 */
const RequestId = () => (
  <input
    type="hidden"
    name="requestId"
    ref={(input) => {
      if (input && !input.value) input.value = crypto.randomUUID();
    }}
  />
);

function Method() {
  const [method, setMethod] = useState("cash");
  return (
    <>
      <Choices
        label="Cómo paga"
        name="method"
        value={method}
        onPick={setMethod}
        width="120px"
        options={[
          { value: "cash", label: "Efectivo" },
          { value: "transfer", label: "Transferencia" },
          { value: "card", label: "Tarjeta" },
        ]}
      />
      {method !== "cash" && <Field label={method === "card" ? "Número de aprobación" : "Número de referencia"} name="reference" hint="Opcional. Sirve para cuadrar con el banco." autoComplete="off" />}
    </>
  );
}

type Props = { memberId: number; plans: Plan[]; previous: Run | null; usual: number | null; today: Day; owner: boolean };

export function SellForm({ memberId, plans, previous, usual, today, owner }: Props) {
  const usualStart = nextStart(previous, today);
  const [planId, setPlanId] = useState(String(usual ?? (plans.length === 1 ? plans[0].id : "")));
  const [how, setHow] = useState("full");
  const [amount, setAmount] = useState("");
  const [start, setStart] = useState<Day>(usualStart);
  const [price, setPrice] = useState<string | null>(null);

  const plan = plans.find((p) => String(p.id) === planId);
  const cents = plan ? (price === null ? plan.priceCents : (toCents(price) ?? plan.priceCents)) : 0;
  const ends = plan && start ? lastDay(start, plan, anchorFor(start, previous)) : null;
  const follows = previous !== null && previous.endsOn >= today && start === usualStart;
  const paying = how === "full" ? cents : how === "part" ? (toCents(amount) ?? 0) : 0;

  return (
    <Form action={sellPlan}>
      <input type="hidden" name="memberId" value={memberId} />
      <RequestId />
      <Choices
        label="Plan"
        name="planId"
        value={planId}
        onPick={(id) => {
          setPlanId(id);
          setPrice(null);
        }}
        width="200px"
        options={plans.map((p) => ({ value: String(p.id), label: p.name, detail: `${pesos(p.priceCents)}, ${lengthInWords(p)}` }))}
      />

      {plan && (
        <>
          <details className="unfold" open={start !== usualStart || undefined}>
            <summary>{owner ? "Cambiar fecha de inicio o precio" : "Cambiar fecha de inicio"}</summary>
            <div className="pair" style={{ paddingTop: 6 }}>
              <Field label="Empieza el" name="startsOn" type="date" value={start} onChange={(event) => setStart(event.target.value)} required />
              {owner && <Field label="Precio" name="price" inputMode="decimal" value={price ?? toField(plan.priceCents)} onChange={(event) => setPrice(event.target.value)} autoComplete="off" />}
            </div>
          </details>

          <Choices
            label="Pago"
            name="how"
            value={how}
            onPick={setHow}
            options={[
              { value: "full", label: "Paga completo" },
              { value: "part", label: "Abona una parte" },
              { value: "later", label: "Paga después" },
            ]}
          />
          {how === "part" && <Field label="Cuánto abona" name="amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="500" autoComplete="off" required autoFocus />}
          {how !== "later" && <Method />}

          <div className="total" aria-live="polite">
            {ends && (
              <strong className="number">
                Del {span(start, ends)}
              </strong>
            )}
            <span className="soft">
              {follows && "Empieza cuando termina lo que ya tiene pagado, así no pierde días. "}
              {how === "part" && paying > 0 && paying < cents && `Queda debiendo ${pesos(cents - paying)}. `}
              {how === "later" && cents > 0 && `Queda debiendo ${pesos(cents)}. `}
            </span>
          </div>
        </>
      )}
      <Submit
        busy="Cobrando…"
        more={
          <Link className="btn text" href={`/admin/clientes/${memberId}`}>
            Cancelar
          </Link>
        }
      >
        {paying > 0 ? `Cobrar ${pesos(paying)}` : how === "part" ? "Cobrar" : how === "later" ? "Vender sin cobrar" : "Vender"}
      </Submit>
    </Form>
  );
}

/** Taking money for a membership already sold. */
export function DebtForm({ memberId, membershipId, owed }: { memberId: number; membershipId: number; owed: number }) {
  const [amount, setAmount] = useState(toField(owed));
  const cents = toCents(amount) ?? 0;
  return (
    <Form action={payDebt}>
      <input type="hidden" name="membershipId" value={membershipId} />
      <RequestId />
      <Field
        label="Cuánto paga"
        name="amount"
        inputMode="decimal"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        hint={cents > 0 && cents < owed ? `Queda debiendo ${pesos(owed - cents)}.` : `Debe ${pesos(owed)}.`}
        autoComplete="off"
        required
      />
      <Method />
      <Submit
        busy="Cobrando…"
        more={
          <Link className="btn text" href={`/admin/clientes/${memberId}`}>
            Cancelar
          </Link>
        }
      >
        {cents > 0 ? `Cobrar ${pesos(cents)}` : "Cobrar"}
      </Submit>
    </Form>
  );
}
