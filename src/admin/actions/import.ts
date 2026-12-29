"use server";

import { redirect } from "next/navigation";
import { answer, enterAsOwner, type Reply } from "@/server/auth/session";
import { checkList, importList, type Check } from "@/server/gym/import";
import { listPlans } from "@/server/gym/plans";
import { read } from "../read";

export type ImportReply = { check: Check } | Reply;

/** Looks at the list first; brings it in only when asked to, reading it all over again. */
export async function importMembers(_: ImportReply, form: FormData): Promise<ImportReply> {
  let check: Check | null = null;
  const reply = await answer(async () => {
    const { db, sql, staff, today } = await enterAsOwner();
    const f = read(form);
    const list = f.raw("list");
    const usual = f.raw("plan") ? f.id("plan") : null;
    const plans = await listPlans(sql, { active: true });
    if (f.flag("go")) {
      const n = await importList(db, staff, list, plans, usual, f.flag("whatsapp"), today);
      redirect(`/admin/clientes?importados=${n}`);
    }
    check = await checkList(sql, list, plans, usual, today);
  });
  return check ? { check } : reply;
}
