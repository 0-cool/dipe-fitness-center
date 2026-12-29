import { showPhone } from "@/lib/phone";
import { SHIFTS } from "@/lib/shifts";
import type { Member } from "@/server/gym/members";
import { Area, Check, Choices, Field } from "./Form";

/** The details of a client, for registering and for editing. */
export function MemberFields({ member, name }: { member?: Member; name?: string }) {
  return (
    <>
      <Field label="Nombre y apellido" name="name" defaultValue={member?.name ?? name} autoComplete="off" required autoFocus={!member} />
      <Field label="Teléfono" name="phone" type="tel" inputMode="tel" defaultValue={member?.phone ? showPhone(member.phone) : ""} placeholder="809-555-0123" autoComplete="off" />
      <Check
        label="Acepta recibir avisos por WhatsApp"
        name="whatsapp"
        defaultChecked={member?.whatsappOk}
        hint="Pregúntaselo. Sin su permiso no aparece el botón para escribirle."
      />
      <Choices
        label="Tanda"
        name="shift"
        defaultValue={member?.shift ?? ""}
        required={false}
        width="110px"
        options={[...Object.entries(SHIFTS).map(([value, label]) => ({ value, label })), { value: "", label: "Sin definir" }]}
      />
      <div className="pair">
        <Field label="Fecha de nacimiento" name="birthday" type="date" defaultValue={member?.birthday ?? ""} hint="Opcional" />
        <Field label="Contacto de emergencia" name="emergency" defaultValue={member?.emergencyContact ?? ""} hint="Opcional. Nombre y teléfono." autoComplete="off" />
      </div>
      <Area label="Notas" name="notes" defaultValue={member?.notes ?? ""} hint="Opcional. Lesiones o cualquier cosa que el equipo deba saber." />
    </>
  );
}
