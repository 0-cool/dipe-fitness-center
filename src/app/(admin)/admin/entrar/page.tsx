import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn } from "@/admin/actions/access";
import { Door } from "@/admin/Door";
import { Field, Form, Submit } from "@/admin/Form";
import { TroublePage } from "@/admin/Trouble";
import { staffFor } from "@/server/auth/accounts";
import { sessionKey } from "@/server/auth/session";
import { ready } from "@/server/db/ready";

export const metadata: Metadata = { title: "Entrar" };

export default async function SignInPage() {
  const key = await sessionKey();
  const state = await ready();
  if ("trouble" in state) return <TroublePage trouble={state.trouble} />;
  if (!state.started) redirect("/admin/instalar");
  if (key && (await staffFor(state.db, key))) redirect("/admin");

  return (
    <Door title="Administración">
      <Form action={signIn}>
        <Field label="Usuario" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
        <Field label="Contraseña" name="password" type="password" autoComplete="current-password" required />
        <Submit busy="Entrando…">Entrar</Submit>
      </Form>
      <p className="hint">Si olvidaste tu contraseña, pídele al dueño que te ponga una nueva.</p>
    </Door>
  );
}
