"use client";

import { useState } from "react";
import { toField } from "@/lib/money";
import { receiveMoney, takeItem } from "./actions/money";
import { Field, Form, Submit } from "./Form";
import { Method, RequestId } from "./PayFields";

type Usual = { concept: string; cents: number };
type Which = "money" | "item" | null;

/** Puts money into a client's account, or takes something out of it. */
export function AccountForms({ memberId, owes, usual }: { memberId: number; /** Centavos to have ready when they are in debt. */ owes: number; usual: Usual[] }) {
  const [open, setOpen] = useState<Which>(null);
  const toggle = (which: Which) => setOpen(open === which ? null : which);
  return (
    <div>
      <div className="group">
        <button type="button" className="btn plain" aria-expanded={open === "money"} onClick={() => toggle("money")}>
          {owes > 0 ? "Cobrar lo que debe" : "Recibir dinero"}
        </button>
        <button type="button" className="btn plain" aria-expanded={open === "item"} onClick={() => toggle("item")}>
          Anotar consumo
        </button>
      </div>
      {open === "money" && (
        <div style={{ paddingTop: 22 }}>
          <Form action={receiveMoney}>
            <input type="hidden" name="memberId" value={memberId} />
            <RequestId />
            <Field
              label="Cuánto entrega"
              name="amount"
              inputMode="decimal"
              defaultValue={owes > 0 ? toField(owes) : ""}
              placeholder="500"
              hint="Queda en su fondo, para los días, la mensualidad o lo que consuma."
              autoComplete="off"
              required
              autoFocus
            />
            <Method />
            <Submit busy="Guardando…">Recibir</Submit>
          </Form>
        </div>
      )}
      {open === "item" && <ItemForm memberId={memberId} usual={usual} />}
    </div>
  );
}

function ItemForm({ memberId, usual }: { memberId: number; usual: Usual[] }) {
  /** Something taken before comes with its price, so the desk types it once. */
  const fillPrice = (input: HTMLInputElement) => {
    const known = usual.find((u) => u.concept.toLowerCase() === input.value.trim().toLowerCase());
    const amount = input.form?.elements.namedItem("amount");
    if (known && amount instanceof HTMLInputElement && !amount.value) amount.value = toField(known.cents);
  };
  return (
    <div style={{ paddingTop: 22 }}>
      <Form action={takeItem} clear>
        <input type="hidden" name="memberId" value={memberId} />
        <RequestId />
        <div className="pair">
          <Field label="Qué se llevó" name="concept" list="consumos" placeholder="Agua" onChange={(event) => fillPrice(event.target)} autoComplete="off" required autoFocus />
          <Field label="Cuánto cuesta" name="amount" inputMode="decimal" placeholder="25" autoComplete="off" required />
        </div>
        <datalist id="consumos">
          {usual.map((u) => (
            <option key={u.concept} value={u.concept} />
          ))}
        </datalist>
        <Submit busy="Anotando…">Descontar</Submit>
      </Form>
    </div>
  );
}
