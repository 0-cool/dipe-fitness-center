import type { Metadata } from "next";
import Link from "next/link";
import { AccountForms } from "@/admin/AccountForms";
import { changeEnd, undo } from "@/admin/actions/money";
import { EntryButton } from "@/admin/EntryButton";
import { Choices, Field, Form, Submit } from "@/admin/Form";
import { memberFrom } from "@/admin/member";
import { Plates } from "@/admin/Plates";
import { StandingWords } from "@/admin/Standing";
import { daysLeft, toneOf } from "@/admin/tone";
import { UnfoldRow } from "@/admin/Unfold";
import { Visits, WEEKS } from "@/admin/Visits";
import { WhatsApp } from "@/admin/WhatsApp";
import { addDays, briefDay, dayOf, daysBetween, longDay, shortDay, span, type Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { showPhone, whatsappLink } from "@/lib/phone";
import { SHIFTS } from "@/lib/shifts";
import { KINDS, type Kind } from "@/lib/templates";
import { enter } from "@/server/auth/session";
import { movementsOf, type Movement } from "@/server/gym/account";
import { visitDays } from "@/server/gym/check-ins";
import { membershipsOf, type Membership } from "@/server/gym/memberships";
import { compose, messagesOf, reminderKind, templates } from "@/server/gym/messages";
import { METHODS } from "@/server/gym/payments";
import { listProducts } from "@/server/gym/products";
import { writtenBefore } from "@/server/gym/sales";

export const metadata: Metadata = { title: "Cliente" };

/** Someone who comes daily adds a line a day. The rest are a click away. */
const SHOWN = 12;

type Query = { recibo?: string; venta?: string; entro?: string; todo?: string };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<Query> };

export default async function MemberPage({ params, searchParams }: Props) {
  const desk = await enter();
  const { sql, staff, today } = desk;
  const member = await memberFrom(params, desk);
  const [memberships, movements, days, texts, messages, products, before, query] = await Promise.all([
    membershipsOf(sql, member.id),
    movementsOf(sql, member.id),
    visitDays(sql, member.id, addDays(today, -7 * WEEKS)),
    templates(sql),
    messagesOf(sql, member.id),
    listProducts(sql, { active: true }),
    writtenBefore(sql),
    searchParams,
  ]);
  const owner = staff.role === "owner";
  const { standing, phone, balance } = member;
  const byDay = standing.state === "daily" || standing.state === "paid";

  /** What was just done, to confirm it and offer the receipt. */
  const done = movements.find((m) => !m.voided && (query.recibo ? String(m.paid?.receipt) === query.recibo : m.kind === "sale" && String(m.id) === query.venta));
  // The old list has nothing to say here: what it brought was paid somewhere else.
  const account = movements.filter((m) => m.kind !== "sale" || !m.imported);
  const shown = query.todo ? account : account.slice(0, SHOWN);

  /** A button to write to this client, if they gave a phone and agreed to it. */
  const write = (kind: Kind, label: string, extra: Parameters<typeof compose>[3] = {}, className?: string) => {
    if (!phone || !member.whatsappOk) return null;
    const body = compose(texts, kind, member, extra);
    return (
      <WhatsApp href={whatsappLink(phone, body)} memberId={member.id} kind={kind} body={body} className={className}>
        {label}
      </WhatsApp>
    );
  };
  const reminder = reminderKind(standing);
  const isNew = !member.imported && daysBetween(dayOf(member.since), today) <= 7;

  return (
    <>
      <Link className="back" href="/admin/clientes">
        Clientes
      </Link>

      {done && (
        <div className="notice" role="status">
          <span>
            <strong>{done.paid ? `Cobrado: ${pesos(done.paid.amountCents)}.` : `${done.concept}: ${balance < 0 ? "queda por cobrar" : "se usó su fondo"}.`}</strong>{" "}
            {[
              query.entro && "Entrada marcada.",
              done.kind === "sale" && standing.until && !byDay && standing.state !== "expired" && `Al día hasta el ${shortDay(standing.until)}.`,
              balance > 0 && `Tiene ${pesos(balance)} en su fondo.`,
              balance < 0 && `Debe ${pesos(-balance)}.`,
            ]
              .filter(Boolean)
              .join(" ")}
          </span>
          <span className="group">
            {done.paid &&
              (done.kind === "sale"
                ? !byDay && write("receipt", "Enviar recibo por WhatsApp", { monto: pesos(done.paid.amountCents), plan: done.concept }, "btn")
                : write("deposit", "Enviar recibo por WhatsApp", { monto: pesos(done.paid.amountCents) }, "btn"))}
            <Link className="btn text" href="/admin">
              Volver a Recepción
            </Link>
          </span>
        </div>
      )}

      <div className="card-head">
        <div>
          <p className="soft number">Cliente {member.id}</p>
          <h1>{member.name}</h1>
          <p className="big" style={{ marginTop: 12 }}>
            {member.archived ? "Archivado" : <StandingWords standing={standing} balance={balance} />}
          </p>
          {standing.until && !byDay && !member.archived && (
            <p className="soft">
              {standing.state === "expired" ? "Terminó" : "Hasta"} el {longDay(standing.until)} de {standing.until.slice(0, 4)}
            </p>
          )}
        </div>
        {!member.archived && (
          <div style={{ display: "grid", gap: 20, justifyItems: "start" }}>
            {!byDay && standing.state !== "none" && <Plates days={daysLeft(standing)} tone={toneOf(standing.state)} />}
            <div className="group">
              {/* Whoever pays by the day is charged on marking their entry, so that comes first. */}
              {byDay && <EntryButton id={member.id} main />}
              <Link className={byDay ? "btn plain" : "btn"} href={`/admin/clientes/${member.id}/cobrar`}>
                {byDay ? "Vender mensualidad" : standing.state === "none" ? "Vender plan" : "Renovar"}
              </Link>
              {!byDay && <EntryButton id={member.id} />}
            </div>
          </div>
        )}
      </div>

      <section className="section" style={{ marginTop: 28 }}>
        <dl className="facts">
          <div>
            <dt>Teléfono</dt>
            <dd className="number">{phone ? <a className="link" href={`tel:+${phone}`}>{showPhone(phone)}</a> : "No lo ha dado"}</dd>
          </div>
          {member.shift && (
            <div>
              <dt>Tanda</dt>
              <dd>{SHIFTS[member.shift]}</dd>
            </div>
          )}
          <div>
            <dt>Cliente desde</dt>
            <dd>
              {member.imported && "Antes del "}
              {shortDay(dayOf(member.since))}
            </dd>
          </div>
          {member.birthday && (
            <div>
              <dt>Nacimiento</dt>
              <dd>{shortDay(member.birthday)}</dd>
            </div>
          )}
          {member.emergencyContact && (
            <div>
              <dt>Emergencia</dt>
              <dd>{member.emergencyContact}</dd>
            </div>
          )}
          {member.notes && (
            <div>
              <dt>Notas</dt>
              <dd>{member.notes}</dd>
            </div>
          )}
        </dl>
        <div className="group" style={{ marginTop: 18 }}>
          <Link className="btn plain" href={`/admin/clientes/${member.id}/editar`}>
            {phone ? "Editar datos" : "Añadir teléfono"}
          </Link>
          {reminder ? write(reminder, "Avisar por WhatsApp") : isNew && write("welcome", "Enviar bienvenida")}
          {phone && member.whatsappOk && !reminder && !isNew && (
            <a className="btn plain" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">
              Escribir por WhatsApp
            </a>
          )}
          {phone && !member.whatsappOk && <span className="soft">No ha aceptado avisos por WhatsApp.</span>}
        </div>
      </section>

      <div className="two">
        <section>
          <div className="section-head">
            <h2>Cuenta</h2>
            <strong className={`number${balance < 0 ? " owes" : ""}`}>{balance > 0 ? `${pesos(balance)} en su fondo` : balance < 0 ? `Debe ${pesos(-balance)}` : "Al corriente"}</strong>
          </div>
          {!member.archived && <AccountForms memberId={member.id} owes={Math.max(0, -balance)} products={products} before={before} />}
          <div style={{ marginTop: 20 }}>
            {account.length === 0 ? (
              <div className="empty">
                <p>Todavía no tiene movimientos.</p>
              </div>
            ) : (
              <ul className="rows">
                {shown.map((m) => (
                  <MovementRow key={`${m.kind}${m.id}`} movement={m} owner={owner} today={today} />
                ))}
              </ul>
            )}
            {shown.length < account.length && (
              <div className="pages">
                <Link className="btn text" href={`/admin/clientes/${member.id}?todo=1`} scroll={false}>
                  Ver los {account.length} movimientos
                </Link>
              </div>
            )}
          </div>
        </section>
        <section>
          <div className="section-head">
            <h2>Asistencia</h2>
          </div>
          <Visits days={days} today={today} last={member.lastVisit} />
          {memberships.length > 0 && (
            <div style={{ marginTop: 34 }}>
              <h2 style={{ marginBottom: 12 }}>Mensualidades</h2>
              <ul className="rows">
                {memberships.map((m) => (
                  <MembershipRow key={m.id} membership={m} owner={owner} />
                ))}
              </ul>
            </div>
          )}
          {messages.length > 0 && (
            <div style={{ marginTop: 34 }}>
              <h2 style={{ marginBottom: 12 }}>Avisos por WhatsApp</h2>
              <ul className="rows">
                {messages.map((m) => (
                  <li key={m.id}>
                    <div className="row">
                      <span>{KINDS[m.kind].name}</span>
                      <span className="detail number">
                        {shortDay(dayOf(m.at))}, {m.by}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function MembershipRow({ membership: m, owner }: { membership: Membership; owner: boolean }) {
  const row = (
    <>
      <span>
        <span className="name">{m.plan}</span>
        <span className="detail number">{span(m.startsOn, m.endsOn)}</span>
        {m.cancelReason && <span className="detail">Anulada: {m.cancelReason}</span>}
      </span>
      <span className="soft">{m.imported && "De tu lista anterior"}</span>
    </>
  );
  if (!owner || m.cancelReason)
    return (
      <li>
        <div className={`row${m.cancelReason ? " gone" : ""}`}>{row}</div>
      </li>
    );
  return (
    <li>
      <UnfoldRow
        label="Cambiar"
        about={`la mensualidad del ${shortDay(m.startsOn)}`}
        more={
          <Form action={changeEnd}>
            <input type="hidden" name="id" value={m.id} />
            <div className="pair">
              <Field label="Nueva fecha de vencimiento" name="endsOn" type="date" defaultValue={m.endsOn} min={m.startsOn} required />
              <Field label="Motivo" name="reason" placeholder="Viaje, lesión, cortesía" autoComplete="off" required />
            </div>
            <Submit className="btn plain">Cambiar fecha</Submit>
          </Form>
        }
      >
        {row}
      </UnfoldRow>
    </li>
  );
}

/** "efectivo, recibo 31. Cobró Rosa." */
function howPaid({ kind, chargedCents, paid, balance, by, imported }: Movement): string {
  if (imported) return "según tu lista de Excel";
  if (!paid) return `${balance >= 0 ? "de su fondo" : "por cobrar"}. Anotó ${by}`;
  const method = `${METHODS[paid.method].toLowerCase()}${paid.reference ? ` ${paid.reference}` : ""}`;
  return `${kind === "sale" && paid.amountCents !== chargedCents ? `entregó ${pesos(paid.amountCents)}, ` : ""}${method}, recibo ${paid.receipt}. Cobró ${by}`;
}

function MovementRow({ movement: m, owner, today }: { movement: Movement; owner: boolean; today: Day }) {
  const isMoney = m.kind === "payment";
  const cents = isMoney ? (m.paid?.amountCents ?? 0) : m.chargedCents;
  const row = (
    <>
      <span>
        <span className="name">{m.concept}</span>
        <span className="detail number">
          {briefDay(m.day, today)}, {howPaid(m)}
        </span>
        {m.voided && (
          <span className="detail">
            Anulado por {m.voided.by}: {m.voided.reason}.{m.kind === "sale" && m.paid && !m.paid.voided && ` Los ${pesos(m.paid.amountCents)} quedaron en su fondo.`}
          </span>
        )}
      </span>
      <span className="end">
        <span className="amount">
          {isMoney || cents < 0 ? "+" : ""}
          {pesos(Math.abs(cents))}
        </span>
        {m.balance !== 0 && <span className="detail number">{m.balance > 0 ? `Fondo ${pesos(m.balance)}` : `Debe ${pesos(-m.balance)}`}</span>}
      </span>
    </>
  );
  if (!owner || m.voided)
    return (
      <li>
        <div className={`row${m.voided ? " gone" : ""}`}>{row}</div>
      </li>
    );
  return (
    <li>
      <UnfoldRow
        label="Anular"
        about={`${m.concept} del ${shortDay(m.day)}`}
        more={
          <Form action={undo}>
            <input type="hidden" name="kind" value={m.kind} />
            <input type="hidden" name="id" value={m.id} />
            {m.kind === "sale" && m.paid && (
              <Choices
                label={`¿Qué pasa con los ${pesos(m.paid.amountCents)}?`}
                name="money"
                defaultValue="back"
                options={[
                  { value: "back", label: "Se le devuelven" },
                  { value: "keep", label: "Quedan en su fondo" },
                ]}
              />
            )}
            <Field label="Motivo" name="reason" hint="Queda tachado, con tu nombre y el motivo." autoComplete="off" required />
            <Submit className="btn danger" busy="Anulando…">
              Anular
            </Submit>
          </Form>
        }
      >
        {row}
      </UnfoldRow>
    </li>
  );
}
