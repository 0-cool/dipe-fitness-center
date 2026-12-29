import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { install } from "@/admin/actions/access";
import { Door } from "@/admin/Door";
import { Field, Form, Submit } from "@/admin/Form";
import { MIN_PASSWORD } from "@/server/auth/passwords";
import { sessionKey } from "@/server/auth/session";
import { setupCode } from "@/server/auth/setup";
import { ready } from "@/server/db/ready";

export const metadata: Metadata = { title: "Primera cuenta" };

export default async function InstallPage() {
  await sessionKey(); // Reads the request, so this page is never built ahead of time.
  const state = await ready();
  // The sign-in page explains what is wrong with the database, and lets in whoever already has an account.
  if ("trouble" in state || state.started) redirect("/admin/entrar");

  const code = setupCode();
  if (code === "")
    return (
      <Door title="Falta el código de instalación" wide>
        <p>
          La base de datos está conectada. Para que nadie más pueda crear la cuenta del dueño, guarda en Netlify una variable llamada <code>ADMIN_SETUP_CODE</code> con un código
          que solo tú sepas, publica el sitio otra vez y vuelve a esta página.
        </p>
      </Door>
    );

  return (
    <Door title="Crea la cuenta del dueño">
      <Form action={install}>
        {code !== null && <Field label="Código de instalación" name="code" hint="El que guardaste en Netlify como ADMIN_SETUP_CODE." autoComplete="off" required />}
        <Field label="Tu nombre" name="name" autoComplete="name" required />
        <Field label="Usuario" name="username" hint="Con él vas a entrar. Sin espacios ni acentos." autoComplete="username" autoCapitalize="none" spellCheck={false} required />
        <Field label="Contraseña" name="password" type="password" hint={`${MIN_PASSWORD} caracteres o más. Tres palabras sueltas funcionan bien.`} autoComplete="new-password" minLength={MIN_PASSWORD} required />
        <Submit busy="Creando…">Crear cuenta y entrar</Submit>
      </Form>
    </Door>
  );
}
