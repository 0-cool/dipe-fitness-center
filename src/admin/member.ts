import { notFound } from "next/navigation";
import type { Shift } from "@/server/auth/session";
import { getMember, type Member } from "@/server/gym/members";

/** The client a page's address points to, or "not found". */
export async function memberFrom(params: Promise<{ id: string }>, { sql, today }: Shift): Promise<Member> {
  const { id } = await params;
  const member = /^\d{1,9}$/.test(id) ? await getMember(sql, Number(id), today) : null;
  return member ?? notFound();
}
