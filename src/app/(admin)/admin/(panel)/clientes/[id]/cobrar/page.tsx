import type { Metadata } from "next";
import Link from "next/link";
import { memberFrom } from "@/admin/member";
import { DebtForm, SellForm } from "@/admin/SellForm";
import { StandingWords } from "@/admin/Standing";
import { span } from "@/lib/dates";
import { enter } from "@/server/auth/session";
import { membershipsOf, runningUntil } from "@/server/gym/memberships";
import { listPlans } from "@/server/gym/plans";

export const metadata: Metadata = { title: "Cobrar" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ deuda?: string; nuevo?: string }> };

export default async function Charge({ params, searchParams }: Props) {
  const shift = await enter();
  const { sql, staff, today } = shift;
  const member = await memberFrom(params, shift);
  const { deuda, nuevo } = await searchParams;
  const [plans, previous, memberships] = await Promise.all([listPlans(sql, { active: true }), runningUntil(sql, member.id), membershipsOf(sql, member.id)]);

  const debt = memberships.find((m) => String(m.id) === deuda && !m.cancelledAt && m.paidCents < m.priceCents);
  /** Most people buy the same plan again. */
  const last = memberships.find((m) => !m.cancelledAt);
  const usual = plans.find((p) => p.name === last?.plan)?.id ?? null;

  return (
    <>
      <Link className="back" href={`/admin/clientes/${member.id}`}>
        {member.name}
      </Link>
      <div className="head">
        <div>
          <h1>{debt ? "Cobrar lo que debe" : nuevo ? "Elige su primer plan" : last ? "Renovar" : "Vender plan"}</h1>
          <p>
            {debt ? (
              `${debt.plan}, del ${span(debt.startsOn, debt.endsOn)}`
            ) : nuevo ? (
              <>
                {member.name} ya es cliente. Su número es el <strong className="number">{member.id}</strong>.
              </>
            ) : (
              <StandingWords standing={member.standing} />
            )}
          </p>
        </div>
      </div>
      {member.archived ? (
        <div className="empty">
          <p>Este cliente está archivado. El dueño puede recuperarlo desde Editar datos.</p>
        </div>
      ) : debt ? (
        <DebtForm memberId={member.id} membershipId={debt.id} owed={debt.priceCents - debt.paidCents} />
      ) : plans.length === 0 ? (
        <div className="empty">
          <p>No hay planes a la venta. {staff.role === "owner" ? "Crea el primero y vuelve a esta página." : "El dueño los crea en la sección Planes."}</p>
          {staff.role === "owner" && (
            <div className="group">
              <Link className="btn" href="/admin/planes">
                Crear un plan
              </Link>
            </div>
          )}
        </div>
      ) : (
        <SellForm memberId={member.id} plans={plans} previous={previous} usual={usual} today={today} owner={staff.role === "owner"} />
      )}
    </>
  );
}
