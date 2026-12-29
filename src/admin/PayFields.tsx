"use client";

import { useState } from "react";
import { Choices, Field } from "./Form";

/**
 * Names one attempt at charging, so sending it twice, or again after an error,
 * counts once. It is made in the browser, on arrival: coming back with the Back
 * button is a new attempt, and so is a form emptied to write down the next one.
 */
export const RequestId = () => (
  <input
    type="hidden"
    name="requestId"
    ref={(input) => {
      if (!input) return;
      const renew = () => void (input.value = crypto.randomUUID());
      if (!input.value) renew();
      const { form } = input;
      form?.addEventListener("reset", renew);
      return () => form?.removeEventListener("reset", renew);
    }}
  />
);

/** How someone pays, with the bank's number when there is one. */
export function Method() {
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
