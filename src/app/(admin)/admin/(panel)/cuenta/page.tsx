import type { Metadata } from "next";
import { changePassword, signOut, signOutOthers } from "@/admin/actions/access";
import { Field, Form, Submit } from "@/admin/Form";
import { MIN_PASSWORD } from "@/server/auth/passwords";
import { enter } from "@/server/auth/session";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function Account() {
  const { staff } = await enter();
  return (
    <>
      <div className="head">
        <div>
          <h1>{staff.name}</h1>
          <p>
            Usuario {staff.username}. {staff.role === "owner" ? "Dueño" : "Recepción"}.
          </p>
        </div>
        <form action={signOut}>
          <button className="btn">Salir</button>
        </form>
      </div>
      <section>
        <h2 style={{ marginBottom: 18 }}>Cambiar contraseña</h2>
        <Form action={changePassword}>
          <input type="text" name="username" value={staff.username} autoComplete="username" readOnly hidden />
          <Field label="Contraseña actual" name="current" type="password" autoComplete="current-password" required />
          <Field label="Contraseña nueva" name="next" type="password" hint={`${MIN_PASSWORD} caracteres o más. Tres palabras sueltas funcionan bien.`} autoComplete="new-password" minLength={MIN_PASSWORD} required />
          <Submit>Cambiar contraseña</Submit>
        </Form>
      </section>
      <section className="section">
        <h2>Otros equipos</h2>
        <p className="soft" style={{ margin: "6px 0 14px", maxWidth: "60ch" }}>
          Si entraste desde un teléfono o una computadora que no es tuya, ciérrala desde aquí.
        </p>
        <Form action={signOutOthers}>
          <Submit className="btn plain" busy="Cerrando…">
            Cerrar mi sesión en los demás equipos
          </Submit>
        </Form>
      </section>
    </>
  );
}
