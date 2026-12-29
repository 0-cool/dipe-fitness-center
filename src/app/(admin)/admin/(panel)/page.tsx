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

export const metadata: Metadata = { title: "Recepción" };

const people = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export default async function FrontDesk() {
  const { sql, staff, today } = await enter();
  const [numbers, visits, due, texts, birthdays] = await Promise.all([
    numbersToday(sql, today),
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
            {staff.role === "owner" && numbers.members > 0 && (
              <>
                Hoy van <strong>{people(numbers.visits, "entrada", "entradas")}</strong> y <strong>{pesos(numbers.takenCents)}</strong> cobrados.{" "}
                <strong>{people(numbers.current, "cliente", "clientes")}</strong> al día.
              </>
            )}
          </p>
        </div>
        <Link className="btn plain" href="/admin/clientes/nuevo">
          Cliente nuevo
        </Link>
      </div>

      {numbers.plans === 0 ? <FirstSteps owner={staff.role === "owner"} /> : <CheckIn />}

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

      {numbers.members > 0 && (
        <div className="two">
          <section>
            <div className="section-head">
              <h2>Entradas de hoy</h2>
              {visits.length > 0 && (
                <Link className="link soft" href="/admin/asistencia">
                  {numbers.visits === 1 ? "Ver asistencia" : `Ver las ${numbers.visits}`}
                </Link>
              )}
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
      )}
    </>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function FirstSteps({ owner }: { owner: boolean }) {
  if (!owner)
    return (
      <div className="empty">
        <p>Todavía no hay planes a la venta. El dueño los crea en la sección Planes.</p>
      </div>
    );
  return (
    <div className="empty">
      <h2>Para empezar</h2>
      <ol className="steps">
        <li>
          <span>
            <Link className="link" href="/admin/planes">
              Crea tus planes
            </Link>{" "}
            con su precio y duración: mensual, quincenal, pase de un día.
          </span>
        </li>
        <li>
          <span>
            <Link className="link" href="/admin/clientes/nuevo">
              Registra a tus clientes
            </Link>
            , o{" "}
            <Link className="link" href="/admin/clientes/importar">
              importa la lista
            </Link>{" "}
            que ya tienes. Cada uno recibe un número para marcar su entrada.
          </span>
        </li>
        <li>
          <span>
            <Link className="link" href="/admin/personal">
              Añade a tu equipo
            </Link>
            , con un usuario por persona. Así queda claro quién cobró cada pago.
          </span>
        </li>
      </ol>
    </div>
  );
}
