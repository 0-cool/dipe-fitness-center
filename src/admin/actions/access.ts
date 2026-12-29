"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { database } from "@/server/db";
import * as accounts from "@/server/auth/accounts";
import { answer, enter, forgetSession, keepSession, sessionKey, visitorIp, type Reply } from "@/server/auth/session";
import { setupCode } from "@/server/auth/setup";
import { read } from "../read";

/** Passwords go through as typed: spaces at the ends count. */
const secret = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function signIn(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const key = await accounts.signIn(await database(), { username: read(form).raw("username"), password: secret(form, "password"), ip: await visitorIp() });
    await keepSession(key);
    redirect("/admin");
  });
}

export async function install(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const f = read(form);
    const account = { name: f.line("name", 60), username: f.raw("username"), password: secret(form, "password") };
    const key = await accounts.createFirstOwner(await database(), account, { code: f.raw("code"), expected: setupCode(), ip: await visitorIp() });
    await keepSession(key);
    redirect("/admin");
  });
}

export async function signOut(): Promise<void> {
  const { db } = await enter();
  const key = await sessionKey();
  if (key) await accounts.signOut(db, key);
  await forgetSession();
  redirect("/admin/entrar");
}

export async function changePassword(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const key = (await sessionKey()) ?? "";
    await accounts.changePassword(db, staff, { current: secret(form, "current"), next: secret(form, "next"), key, ip: await visitorIp() });
    return { ok: "Contraseña cambiada. En los demás equipos hay que entrar otra vez." };
  });
}

export async function signOutOthers(): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    await accounts.signOutOthers(db, staff, (await sessionKey()) ?? "");
    return { ok: "Listo. Solo queda abierto este equipo." };
  });
}

export async function addStaff(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    const name = f.line("name", 60);
    await accounts.addStaff(db, staff, { name, username: f.raw("username"), password: secret(form, "password"), role: f.one("role", ["desk", "owner"]) });
    refresh();
    return { ok: `${name} ya puede entrar.` };
  });
}

export async function resetPassword(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    await accounts.resetPassword(db, staff, read(form).id("id"), secret(form, "password"));
    return { ok: "Contraseña cambiada." };
  });
}

export async function setStaffActive(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await accounts.setStaffActive(db, staff, f.id("id"), f.one("active", ["yes", "no"]) === "yes");
    refresh();
  });
}
