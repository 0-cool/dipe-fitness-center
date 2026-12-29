"use server";

import { refresh } from "next/cache";
import { answer, enter, type Reply } from "@/server/auth/session";
import { saveTemplate } from "@/server/gym/messages";
import { read } from "../read";

export async function storeTemplate(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await saveTemplate(db, staff, f.raw("kind"), f.long("text") ?? "");
    refresh();
    return { ok: "Mensaje guardado." };
  });
}
