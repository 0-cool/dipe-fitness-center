import type { Metadata } from "next";
import Link from "next/link";
import { memberFrom } from "@/admin/member";
import { SellForm } from "@/admin/SellForm";
import { StandingWords } from "@/admin/Standing";
import { mayTrain } from "@/lib/membership";
import { enter } from "@/server/auth/session";
import { justCame } from "@/server/gym/check-ins";
import { membershipsOf, runningUntil } from "@/server/gym/memberships";
import { dayPlan, joiningPlan, listPlans, monthPlan, type Plan } from "@/server/gym/plans";

export const metadata: Metadata = { title: "Cobrar" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ plan?: string; nuevo?: string }> };

export default async function Charge({ params, searchParams }: Props) {
  const desk = await enter();
  const { sql, staff, today } = desk;
  const member = await memberFrom(params, desk);
  const query = await searchParams;
  const [plans, previous, memberships, came] = await Promise.all([
    listPlans(sql, { active: true }),
    runningUntil(sql, member.id),
    membershipsOf(sql, member.id),
    justCame(sql, member.id, today),
  ]);

  /** Whoever has never had a month is offered the enrolment. The rest, what they had, or a plain month. */
  const last = memberships.find((m) => !m.cancelReason);
  const isNew = !last && !member.imported;
  const again = plans.find((p) => !p.joining && p.name === last?.plan) ?? monthPlan(plans);
  const first = query.plan === "dia" ? dayPlan(plans) : isNew ? (query.nuevo ? null : (joiningPlan(plans) ?? again)) : again;
  const order = (p: Plan) => (p.joining === isNew ? 0 : 1);

  return (
    <>
      <Link className="back" href={`/admin/clientes/${member.id}`}>
        {member.name}
      </Link>
      <div className="head">
        <div>
          <h1>{query.plan === "dia" ? "Cobrar el día" : query.nuevo ? "¿Qué va a pagar?" : last ? "Renovar" : "Vender plan"}</h1>
          <p>
            {query.nuevo ? (
              <>
                {member.name} ya es cliente. Su número es el <strong className="number">{member.id}</strong>.
              </>
            ) : (
              <StandingWords standing={member.standing} balance={member.balance} />
            )}
          </p>
        </div>
      </div>
      {member.archived ? (
        <div className="empty">
          <p>Este cliente está archivado. El dueño puede recuperarlo desde Editar datos.</p>
        </div>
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
        <SellForm
          memberId={member.id}
          plans={plans.toSorted((a, b) => order(a) - order(b))}
          first={first?.id ?? null}
          previous={previous}
          balance={member.balance}
          today={today}
          owner={staff.role === "owner"}
          mayEnter={came === null && !mayTrain(member.standing)}
        />
      )}
    </>
  );
}
