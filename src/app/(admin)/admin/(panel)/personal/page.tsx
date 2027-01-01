import type { Metadata } from "next";
import Link from "next/link";
import { addStaff, resetPassword, setStaffActive } from "@/admin/actions/access";
import { Choices, Field, Form, Submit } from "@/admin/Form";
import { UnfoldRow } from "@/admin/Unfold";
import { dayAndMonth, dayOf, shortDay, timeOf } from "@/lib/dates";
import { listStaff, type StaffRow } from "@/server/auth/accounts";
import { MIN_PASSWORD } from "@/server/auth/passwords";
import { enterAsOwner } from "@/server/auth/session";
import { recentActivity } from "@/server/gym/log";

export const metadata: Metadata = { title: "Personal" };

const ROLES = { owner: "Dueño", desk: "Recepción" };

export default async function Team() {
  const { sql, staff: me } = await enterAsOwner();
  const [team, activity] = await Promise.all([listStaff(sql), recentActivity(sql)]);
  return (
    <>
      <div className="head">
        <div>
          <h1>Personal</h1>
          <p>Un usuario por persona, para saber quién cobró y quién marcó cada entrada.</p>
        </div>
      </div>
      <div className="two" style={{ marginTop: 0 }}>
        <section>
          <ul className="rows">
            {team.map((person) => (
              <li key={person.id}>
                {person.id === me.id ? (
                  <div className="row">
                    <Person person={person} />
                  </div>
                ) : (
                  <UnfoldRow
                    label="Cambiar"
                    about={`a ${person.name}`}
                    more={
                      <>
                        {person.active && (
                          <Form action={resetPassword}>
                            <input type="hidden" name="id" value={person.id} />
                            <Field label="Contraseña nueva" name="password" type="text" hint="Dásela en persona. Se cierra su sesión en todos los equipos." autoComplete="off" minLength={MIN_PASSWORD} required />
                            <Submit className="btn plain">Cambiar contraseña</Submit>
                          </Form>
                        )}
                        <Form action={setStaffActive}>
                          <input type="hidden" name="id" value={person.id} />
                          <input type="hidden" name="active" value={person.active ? "no" : "yes"} />
                          <Submit className={person.active ? "btn danger" : "btn plain"}>{person.active ? "Quitar acceso" : "Devolver acceso"}</Submit>
                        </Form>
                      </>
                    }
                  >
                    <Person person={person} />
                  </UnfoldRow>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 style={{ marginBottom: 18 }}>Persona nueva</h2>
          <Form action={addStaff} clear>
            <Field label="Nombre" name="name" autoComplete="off" required />
            <Field label="Usuario" name="username" hint="Sin espacios ni acentos." autoComplete="off" autoCapitalize="none" spellCheck={false} required />
            <Field label="Contraseña" name="password" type="text" hint={`${MIN_PASSWORD} caracteres o más. Luego la puede cambiar en Mi cuenta.`} autoComplete="off" minLength={MIN_PASSWORD} required />
            <Choices
              label="Puede"
              name="role"
              defaultValue="desk"
              width="220px"
              options={[
                { value: "desk", label: "Atender recepción", detail: "Clientes, entradas, ventas, cobros y la caja del día" },
                { value: "owner", label: "Todo, como dueño", detail: "También precios, productos, anulaciones, ingresos y personal" },
              ]}
            />
            <Submit>Crear usuario</Submit>
          </Form>
        </section>
      </div>
      <section className="section">
        <div className="section-head">
          <h2>Registro de cambios</h2>
          <span className="soft">Anulaciones, precios especiales y otros cambios delicados</span>
        </div>
        {activity.length === 0 ? (
          <div className="empty">
            <p>Todavía no hay nada que mostrar.</p>
          </div>
        ) : (
          <ul className="rows">
            {activity.map((entry) => (
              <li key={entry.id}>
                <div className="row log">
                  <span className="soft number">
                    {dayAndMonth(dayOf(entry.at))}, {timeOf(entry.at)}
                  </span>
                  <span>
                    <strong>{entry.action}</strong>
                    {entry.member && (
                      <>
                        {" "}
                        a{" "}
                        <Link className="link" href={`/admin/clientes/${entry.member_id}`}>
                          {entry.member}
                        </Link>
                      </>
                    )}
                    <span className="detail">
                      {entry.detail && `${entry.detail.replace(/\.$/, "")}. `}Lo hizo {entry.staff}.
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Person({ person }: { person: StaffRow }) {
  return (
    <>
      <span>
        <span className={person.active ? "name" : "name soft"}>{person.name}</span>
        <span className="detail">
          {person.username}. {person.lastLogin ? `Entró por última vez el ${shortDay(dayOf(person.lastLogin))}` : "Todavía no ha entrado"}.
        </span>
      </span>
      <span className="soft">{person.active ? ROLES[person.role] : "Sin acceso"}</span>
    </>
  );
}
