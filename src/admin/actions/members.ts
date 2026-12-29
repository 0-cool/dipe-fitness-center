"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { showPhone } from "@/lib/phone";
import { SHIFTS, type Shift } from "@/lib/shifts";
import { answer, enter, type Reply } from "@/server/auth/session";
import { addMember, archiveMember, editMember, samePhone, type MemberInput } from "@/server/gym/members";
import { Rule } from "@/server/gym/rule";
import { read } from "../read";

function readMember(form: FormData, today: string): MemberInput {
  const f = read(form);
  const name = f.line("name", 80);
  if (name.length < 3) throw new Rule("Escribe el nombre y el apellido.", "name");
  const phone = f.phone("phone");
  const whatsappOk = f.flag("whatsapp");
  if (whatsappOk && !phone) throw new Rule("Para enviarle avisos hace falta su teléfono.", "phone");
  const birthday = f.day("birthday");
  if (birthday && (birthday > today || birthday < "1900-01-01")) throw new Rule("Revisa la fecha de nacimiento.", "birthday");
  const shift = f.raw("shift") ? f.one("shift", Object.keys(SHIFTS) as Shift[]) : null;
  return { name, phone, whatsappOk, shift, birthday, emergencyContact: f.optional("emergency"), notes: f.long("notes") };
}

/** Families share phones, so a repeated one is worth a question, not a refusal. */
async function askAboutPhone(sql: Parameters<typeof samePhone>[0], phone: string | null, id: number | null, form: FormData): Promise<Reply> {
  if (!phone || read(form).flag("confirm")) return null;
  const other = await samePhone(sql, phone, id);
  return other && { error: `El ${showPhone(phone)} ya es de ${other.name} (${other.id}).`, field: "phone", confirm: "Es otra persona, guardar igual" };
}

export async function createMember(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, sql, staff, today } = await enter();
    const input = readMember(form, today);
    const question = await askAboutPhone(sql, input.phone, null, form);
    if (question) return question;
    const id = await addMember(db, staff, input);
    redirect(`/admin/clientes/${id}/cobrar?nuevo=1`);
  });
}

export async function updateMember(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, sql, staff, today } = await enter();
    const id = read(form).id("id");
    const input = readMember(form, today);
    const question = await askAboutPhone(sql, input.phone, id, form);
    if (question) return question;
    await editMember(db, staff, id, input);
    redirect(`/admin/clientes/${id}`);
  });
}

export async function setArchived(_: Reply, form: FormData): Promise<Reply> {
  return answer(async () => {
    const { db, staff } = await enter();
    const f = read(form);
    await archiveMember(db, staff, f.id("id"), f.one("archived", ["yes", "no"]) === "yes");
    refresh();
  });
}
