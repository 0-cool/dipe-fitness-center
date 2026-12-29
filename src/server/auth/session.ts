import "server-only";
import { cookies, headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { today, type Day } from "@/lib/dates";
import { database, NoDatabase, type Database, type Sql } from "../db";
import { Rule, type Staff } from "../gym/rule";
import { SESSION_DAYS, staffFor } from "./accounts";

const COOKIE = "dipe_sesion";

/** Someone at work: who they are, the database and the day it is. */
export type Desk = { db: Database; sql: Sql; staff: Staff; today: Day };

/**
 * Who is asking. Every page and every action starts here: anyone without a
 * session is sent to the sign-in page before a single row is read.
 */
export const enter = cache(async (): Promise<Desk> => {
  const key = await sessionKey();
  if (!key) redirect("/admin/entrar");
  const db = await database().catch((error) => {
    if (error instanceof NoDatabase) redirect("/admin/entrar");
    throw error;
  });
  const staff = await staffFor(db, key);
  if (!staff) redirect("/admin/entrar");
  return { db, sql: db.sql, staff, today: today() };
});

/** The same, for pages only the owner may see. */
export async function enterAsOwner(): Promise<Desk> {
  const desk = await enter();
  if (desk.staff.role !== "owner") redirect("/admin");
  return desk;
}

export const sessionKey = async () => (await cookies()).get(COOKIE)?.value;

export async function keepSession(key: string) {
  (await cookies()).set(COOKIE, key, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    // Never sent to the public site.
    path: "/admin",
    maxAge: SESSION_DAYS.most * 86_400,
  });
}

export const forgetSession = async () => (await cookies()).delete({ name: COOKIE, path: "/admin" });

/** Where a request comes from. Netlify fills in the first header itself, so it cannot be faked there. */
export async function visitorIp(): Promise<string> {
  const all = await headers();
  return all.get("x-nf-client-connection-ip") ?? all.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
}

/** What a form hears back. */
export type Reply = { error: string; field?: string; confirm?: string } | { ok: string } | null;

/** Runs an action, turning rules into messages and hiding everything else from the screen. */
export async function answer(work: () => Promise<Reply | void>): Promise<Reply> {
  try {
    return (await work()) ?? null;
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Rule) return { error: error.message, field: error.field, confirm: error.confirm };
    console.error(error);
    return { error: "No se pudo guardar. Revisa la conexión y prueba otra vez." };
  }
}
