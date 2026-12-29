import type { Metadata } from "next";
import Link from "next/link";
import { setArchived, updateMember } from "@/admin/actions/members";
import { Form, Submit } from "@/admin/Form";
import { memberFrom } from "@/admin/member";
import { MemberFields } from "@/admin/MemberFields";
import { enter } from "@/server/auth/session";

export const metadata: Metadata = { title: "Datos del cliente" };

export default async function EditMember({ params }: { params: Promise<{ id: string }> }) {
  const shift = await enter();
  const member = await memberFrom(params, shift);
  return (
    <>
      <Link className="back" href={`/admin/clientes/${member.id}`}>
        {member.name}
      </Link>
      <div className="head">
        <h1>Datos del cliente</h1>
      </div>
      <Form action={updateMember}>
        <input type="hidden" name="id" value={member.id} />
        <MemberFields member={member} />
        <Submit
          more={
            <Link className="btn text" href={`/admin/clientes/${member.id}`}>
              Cancelar
            </Link>
          }
        >
          Guardar
        </Submit>
      </Form>
      {shift.staff.role === "owner" && (
        <section className="section">
          <h2>{member.archived ? "Este cliente está archivado" : "Archivar"}</h2>
          <p className="soft" style={{ margin: "6px 0 14px", maxWidth: "60ch" }}>
            {member.archived
              ? "No aparece en las listas. Sus pagos y entradas siguen guardados."
              : "Para quien ya no va a volver. Deja de aparecer en las listas, y sus pagos y entradas siguen guardados."}
          </p>
          <Form action={setArchived}>
            <input type="hidden" name="id" value={member.id} />
            <input type="hidden" name="archived" value={member.archived ? "no" : "yes"} />
            <Submit className="btn plain">{member.archived ? "Recuperar cliente" : "Archivar cliente"}</Submit>
          </Form>
        </section>
      )}
    </>
  );
}
