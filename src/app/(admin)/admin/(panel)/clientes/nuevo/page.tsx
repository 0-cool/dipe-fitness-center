import type { Metadata } from "next";
import Link from "next/link";
import { createMember } from "@/admin/actions/members";
import { Form, Submit } from "@/admin/Form";
import { MemberFields } from "@/admin/MemberFields";
import { enter } from "@/server/auth/session";

export const metadata: Metadata = { title: "Cliente nuevo" };

export default async function NewMember({ searchParams }: { searchParams: Promise<{ nombre?: string }> }) {
  await enter();
  const { nombre } = await searchParams;
  return (
    <>
      <Link className="back" href="/admin/clientes">
        Clientes
      </Link>
      <div className="head">
        <h1>Cliente nuevo</h1>
      </div>
      <Form action={createMember}>
        <MemberFields name={typeof nombre === "string" ? nombre.slice(0, 80) : undefined} />
        <Submit>Guardar y elegir plan</Submit>
      </Form>
    </>
  );
}
