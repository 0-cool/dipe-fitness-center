import type { Metadata } from "next";
import { BlankList, TemplateForm } from "@/admin/TemplateForm";
import { addDays, shortDay } from "@/lib/dates";
import { KINDS, whenInWords, type Blanks, type Kind } from "@/lib/templates";
import { enterAsOwner } from "@/server/auth/session";
import { templates } from "@/server/gym/messages";

export const metadata: Metadata = { title: "Mensajes" };

export default async function Messages() {
  const { sql, today } = await enterAsOwner();
  const texts = await templates(sql);
  /** A made-up client, to show how each message reads. */
  const sample = (kind: Kind): Blanks => ({
    nombre: "Ana",
    numero: "1001",
    plan: "Mensualidad",
    monto: kind === "deposit" ? "RD$500" : "RD$950",
    fecha: shortDay(addDays(today, { soon: 3, today: 0, expired: -4, receipt: 30, deposit: 30, welcome: 30 }[kind])),
    cuando: whenInWords(3),
    saldo: "RD$500 a favor",
  });
  return (
    <>
      <div className="head">
        <div>
          <h1>Mensajes</h1>
          <p>Lo que se escribe en WhatsApp al avisar a un cliente. Antes de enviar se puede retocar.</p>
        </div>
      </div>
      <section>
        <h2 style={{ marginBottom: 12 }}>Datos que se rellenan solos</h2>
        <BlankList />
      </section>
      {(Object.keys(KINDS) as Kind[]).map((kind) => (
        <section key={kind}>
          <div className="section-head">
            <h2>{KINDS[kind].name}</h2>
            <span className="soft">{KINDS[kind].when}</span>
          </div>
          <TemplateForm kind={kind} text={texts[kind]} sample={sample(kind)} />
        </section>
      ))}
    </>
  );
}
