import type { Metadata } from "next";
import Link from "next/link";
import { CheckIn } from "@/admin/CheckIn";
import { DueRow } from "@/admin/DueRow";
import { VisitRow } from "@/admin/VisitRow";
import { longDay } from "@/lib/dates";
import { SOON } from "@/lib/membership";
import { pesos } from "@/lib/money";
import { enter } from "@/server/auth/session";
import { visitsOn } from "@/server/gym/check-ins";
import { dueMembers, templates } from "@/server/gym/messages";
import { birthdaysOn, numbersToday } from "@/server/gym/numbers";
import { listPlans, type Plan } from "@/server/gym/plans";

export const metadata: Metadata = { title: "Recepción" };

const people = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export default async function FrontDesk() {
  const { sql, staff, today } = await enter();
  const numbers = await numbersToday(sql, today);
  const owner = staff.role === "owner";
  if (numbers.members === 0) return <FirstSteps owner={owner} plans={await listPlans(sql, { active: true })} />;

  const [visits, due, texts, birthdays] = await Promise.all([
    visitsOn(sql, today, 12),
    dueMembers(sql, today, { ahead: SOON, behind: 0 }),
    templates(sql),
    birthdaysOn(sql, today),
  ]);
  const soon = [...due.today, ...due.ahead];

  return (
    <>
      <div className="head">
        <div>
          <h1>Recepción</h1>
          <p className="number">
            {capital(longDay(today))}.{" "}
            {owner && (
              <>
                Hoy van <strong>{people(numbers.visits, "entrada", "entradas")}</strong> y <strong>{pesos(numbers.takenCents)}</strong> cobrados.{" "}
                <strong>{people(numbers.current, "mensualidad", "mensualidades")}</strong> al día.
              </>
            )}
          </p>
        </div>
        <Link className="btn plain" href="/admin/clientes/nuevo">
          Cliente nuevo
        </Link>
      </div>

      <CheckIn />

      {birthdays.length > 0 && (
        <p style={{ marginTop: 26 }}>
          {birthdays.length === 1 ? "Hoy cumple años " : "Hoy cumplen años "}
          {birthdays.map((b, i) => (
            <span key={b.id}>
              {i > 0 && (i === birthdays.length - 1 ? " y " : ", ")}
              <Link className="link" href={`/admin/clientes/${b.id}`}>
                {b.name}
              </Link>
            </span>
          ))}
          .
        </p>
      )}

      <div className="two">
        <section>
          <div className="section-head">
            <h2>Entradas de hoy</h2>
            <Link className="link soft" href="/admin/asistencia">
              {visits.length < numbers.visits ? `Ver las ${numbers.visits}` : "Ver asistencia"}
            </Link>
          </div>
          {visits.length === 0 ? (
            <div className="empty">
              <p>Todavía no ha entrado nadie.</p>
            </div>
          ) : (
            <ul className="rows">
              {visits.map((visit) => (
                <VisitRow key={visit.id} visit={visit} undo />
              ))}
            </ul>
          )}
        </section>
        <section>
          <div className="section-head">
            <h2>Vencen pronto</h2>
            <Link className="link soft" href="/admin/vencimientos">
              Ver todos los vencimientos
            </Link>
          </div>
          {soon.length === 0 ? (
            <div className="empty">
              <p>Nadie vence en los próximos {SOON} días.</p>
            </div>
          ) : (
            <ul className="rows">
              {soon.slice(0, 12).map((member) => (
                <DueRow key={member.id} member={member} texts={texts} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What to do in an empty gym. Prices come first, because everything charged afterwards depends on them. */
function FirstSteps({ owner, plans }: { owner: boolean; plans: Plan[] }) {
  if (!owner)
    return (
      <>
        <div className="head">
          <h1>Recepción</h1>
        </div>
        <div className="empty">
          <p>Todavía no hay clientes. Registra al primero, o espera a que el dueño suba la lista.</p>
          <div className="group">
            <Link className="btn" href="/admin/clientes/nuevo">
              Cliente nuevo
            </Link>
          </div>
        </div>
      </>
    );
  return (
    <>
      <div className="head">
        <h1>Para empezar</h1>
      </div>
      <ol className="steps" style={{ gap: 40 }}>
        <li>
          <div>
            <h2>Revisa tus precios</h2>
            {plans.length > 0 && (
              <ul className="rows" style={{ margin: "14px 0", maxWidth: 460 }}>
                {plans.map((plan) => (
                  <li key={plan.id}>
                    <div className="row">
                      <span>{plan.name}</span>
                      <span className="amount">{pesos(plan.priceCents)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Link className="btn plain" href="/admin/planes">
              {plans.length > 0 ? "Cambiar precios" : "Crear planes"}
            </Link>
          </div>
        </li>
        <li>
          <div>
            <h2>Trae a tus clientes</h2>
            <p>Sube el Excel que ya usas. Cada quien conserva su número.</p>
            <div className="group" style={{ marginTop: 14 }}>
              <Link className="btn" href="/admin/clientes/importar">
                Subir mi Excel
              </Link>
              <Link className="btn text" href="/admin/clientes/nuevo">
                Registrar uno a mano
              </Link>
            </div>
          </div>
        </li>
        <li>
          <div>
            <h2>Añade a tu equipo</h2>
            <p>Un usuario por persona, para saber quién cobró cada pago.</p>
            <div className="group" style={{ marginTop: 14 }}>
              <Link className="btn plain" href="/admin/personal">
                Crear usuarios
              </Link>
            </div>
          </div>
        </li>
      </ol>
    </>
  );
}
