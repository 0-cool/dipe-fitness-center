"use server";

import { redirect } from "next/navigation";
import { answer, enterAsOwner, type Reply } from "@/server/auth/session";
import { checkRows, importRows, openFile, undoImport, type Check } from "@/server/gym/import";
import { listPlans } from "@/server/gym/plans";
import { cells } from "@/server/gym/sheet";
import { read } from "../read";

/** What the page needs to show before saving, without sending every visit back to the browser. */
export type Preview = Omit<Check, "ready" | "phones"> & {
  total: number;
  months: { running: number; ended: number };
  byDay: number;
  visits: number;
  fund: { people: number; cents: number };
  /** New clients who bring a phone, and clients from before who will get theirs. */
  phones: { fresh: number; completed: number };
  sample: { line: number; name: string; phone: string | null; until: string | null; byDay: boolean; balance: number }[];
};
export type ImportReply = { preview: Preview } | Reply;

const SAMPLE = 8;

function summarize({ ready, phones, ...rest }: Check, today: string): Preview {
  const months = ready.filter((r) => r.until);
  const running = months.filter((r) => r.until! >= today).length;
  const fund = ready.filter((r) => r.balance > 0);
  return {
    ...rest,
    total: ready.length,
    months: { running, ended: months.length - running },
    byDay: ready.filter((r) => r.byDay).length,
    visits: ready.reduce((sum, r) => sum + r.visits.reduce((n, v) => n + v.times, 0), 0),
    fund: { people: fund.length, cents: fund.reduce((sum, r) => sum + r.balance, 0) },
    phones: { fresh: ready.filter((r) => r.phone).length, completed: phones.length },
    sample: ready.slice(0, SAMPLE).map(({ line, name, phone, until, byDay, balance }) => ({ line, name, phone, until, byDay, balance })),
  };
}

/** Looks at the list first; brings it in only when asked to, reading it all over again. */
export async function importMembers(_: ImportReply, form: FormData): Promise<ImportReply> {
  let preview: Preview | null = null;
  const reply = await answer(async () => {
    const { db, sql, staff, today } = await enterAsOwner();
    const f = read(form);
    const file = f.file("file");
    const rows = file ? await openFile(file.name, await file.arrayBuffer()) : cells(f.raw("list"));
    const plans = await listPlans(sql, { active: true });
    const usualPlanId = f.raw("plan") ? f.id("plan") : null;
    if (f.flag("go")) {
      const { members, phones } = await importRows(db, staff, rows, plans, { fileName: file?.name.slice(0, 120) ?? "Lista pegada", usualPlanId, whatsappOk: f.flag("whatsapp") }, today);
      redirect(`/admin/clientes?importados=${members}&telefonos=${phones}`);
    }
    preview = summarize(await checkRows(sql, rows, plans, usualPlanId, today), today);
  });
  return preview ? { preview } : reply;
}

export async function takeBackImport(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enterAsOwner();
    const { removed, kept } = await undoImport(db, staff, read(form).id("id"));
    redirect(`/admin/clientes/importar?quitados=${removed}&quedan=${kept}`);
  });
}
