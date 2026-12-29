import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "@/admin/ImportForm";
import { enterAsOwner } from "@/server/auth/session";
import { listPlans } from "@/server/gym/plans";

export const metadata: Metadata = { title: "Importar clientes" };

export default async function ImportPage() {
  const { sql } = await enterAsOwner();
  const plans = await listPlans(sql, { active: true });
  return (
    <>
      <Link className="back" href="/admin/clientes">
        Clientes
      </Link>
      <div className="head">
        <div>
          <h1>Importar clientes</h1>
          <p>Trae la lista que ya tienes, con la fecha en que vence cada uno. No se guarda nada hasta que la revises.</p>
        </div>
      </div>
      {plans.length === 0 ? (
        <div className="empty">
          <p>Primero crea tus planes, para saber cuál tiene cada cliente.</p>
          <div className="group">
            <Link className="btn" href="/admin/planes">
              Crear planes
            </Link>
          </div>
        </div>
      ) : (
        <ImportForm plans={plans.map(({ id, name }) => ({ id, name }))} />
      )}
    </>
  );
}
