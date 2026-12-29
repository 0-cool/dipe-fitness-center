"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { timeOf } from "@/lib/dates";
import { inWords } from "@/lib/membership";
import { pesos } from "@/lib/money";
import { isKind } from "@/lib/templates";
import { enter, type Reply, answer } from "@/server/auth/session";
import { checkIn, undoCheckIn } from "@/server/gym/check-ins";
import { logMessage } from "@/server/gym/messages";
import { Rule } from "@/server/gym/rule";
import { daysLeft, toneOf, type Tone } from "../tone";
import { read } from "../read";

export type Outcome = {
  id: number;
  name: string;
  result: "in" | "repeated" | "stopped";
  /** What happened, then how the member stands. */
  lines: string[];
  tone: Tone;
  days: number;
  /** Whether it makes sense to offer a renewal. */
  renew: boolean;
};

/** Marks an entry from the front desk. `force` lets in someone who is not paid up. */
export async function markEntry(memberId: number, force: boolean): Promise<Outcome | { error: string }> {
  try {
    const { db, staff, today } = await enter();
    if (!Number.isInteger(memberId)) throw new Rule("Ese cliente no existe.");
    const entry = await checkIn(db, staff, memberId, { force: force === true }, today);
    const { standing, owed } = entry;
    if (entry.result === "in") refresh();
    const said = {
      in: "Entrada marcada.",
      repeated: entry.result === "repeated" ? `Ya marcó entrada hoy, a las ${timeOf(entry.at)}` : "",
      stopped: standing.state === "upcoming" ? "Su membresía todavía no empieza." : "No está al día.",
    }[entry.result];
    const tone = toneOf(standing.state);
    return {
      id: memberId,
      name: entry.name,
      result: entry.result,
      lines: [`${said} ${inWords(standing)}.`, ...(entry.birthday ? ["Hoy cumple años."] : []), ...(owed > 0 ? [`Debe ${pesos(owed)}.`] : [])],
      // Red is for stopping someone, whatever the reason.
      tone: tone === "none" ? "bad" : tone,
      days: daysLeft(standing),
      renew: tone !== "ok",
    };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Rule) return { error: error.message };
    console.error(error);
    return { error: "No se pudo marcar la entrada. Revisa la conexión y prueba otra vez." };
  }
}

export async function undoEntry(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff, today } = await enter();
    await undoCheckIn(db, staff, read(form).id("id"), today);
    refresh();
  });
}

export async function noteMessage(memberId: number, kind: string, body: string): Promise<void> {
  const { db, staff } = await enter();
  if (!Number.isInteger(memberId) || !isKind(kind) || typeof body !== "string") return;
  await logMessage(db, staff, memberId, kind, body);
  refresh();
}
