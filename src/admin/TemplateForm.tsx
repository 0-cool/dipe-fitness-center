"use client";

import { useState } from "react";
import { BLANKS, DEFAULT_TEMPLATES, fill, type Blanks, type Kind } from "@/lib/templates";
import { storeTemplate } from "./actions/messages";
import { Area, Form, Submit } from "./Form";

/** A message being written, next to how a client will read it. */
export function TemplateForm({ kind, text, sample }: { kind: Kind; text: string; sample: Blanks }) {
  const [draft, setDraft] = useState(text);
  const original = DEFAULT_TEMPLATES[kind];
  return (
    <div className="pair" style={{ gap: "18px 40px" }}>
      <Form action={storeTemplate}>
        <input type="hidden" name="kind" value={kind} />
        <Area label="Mensaje" name="text" rows={5} maxLength={600} value={draft} onChange={(event) => setDraft(event.target.value)} required />
        <Submit
          className="btn plain"
          more={
            draft !== original && (
              <button type="button" className="btn text" onClick={() => setDraft(original)}>
                Volver al original
              </button>
            )
          }
        >
          Guardar
        </Submit>
      </Form>
      <div>
        <p style={{ fontWeight: 600, marginBottom: 7 }}>Así lo lee el cliente</p>
        <p style={{ padding: "12px 14px", background: "var(--brand-black)", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{fill(draft, sample)}</p>
      </div>
    </div>
  );
}

export function BlankList() {
  return (
    <dl className="facts">
      {Object.entries(BLANKS).map(([name, meaning]) => (
        <div key={name}>
          <dt>
            <code>{`{${name}}`}</code>
          </dt>
          <dd>{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}
