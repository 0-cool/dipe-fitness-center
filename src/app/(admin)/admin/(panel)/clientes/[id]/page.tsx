import type { Metadata } from "next";
import Link from "next/link";
import { changeEnd, undoPayment, undoSale } from "@/admin/actions/money";
import { EntryButton } from "@/admin/EntryButton";
import { Field, Form, Submit } from "@/admin/Form";
import { memberFrom } from "@/admin/member";
import { Plates } from "@/admin/Plates";
import { StandingWords } from "@/admin/Standing";
import { UnfoldRow } from "@/admin/Unfold";
import { daysLeft, toneOf } from "@/admin/tone";
import { Visits, WEEKS } from "@/admin/Visits";
import { WhatsApp } from "@/admin/WhatsApp";
import { addDays, dayOf, daysBetween, longDay, shortDay, span } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { showPhone, whatsappLink } from "@/lib/phone";
import { KINDS, type Kind } from "@/lib/templates";
import { enter } from "@/server/auth/session";
import { visitDays } from "@/server/gym/check-ins";
import type { Member } from "@/server/gym/members";
import { membershipsOf, type Membership } from "@/server/gym/memberships";
import { compose, messagesOf, reminderKind, templates } from "@/server/gym/messages";
import { METHODS, paymentsOf, type Payment } from "@/server/gym/payments";

export const metadata: Metadata = { title: "Cliente" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ recibo?: string; venta?: string }> };

export default async function MemberPage({ params, searchParams }: Props) {
  const shift = await enter();
  const { sql, staff, today } = shift;
  const member = await memberFrom(params, shift);
  const [memberships, payments, days, texts, messages, query] = await Promise.all([
    membershipsOf(sql, member.id),
    paymentsOf(sql, member.id),
    visitDays(sql, member.id, addDays(today, -7 * WEEKS)),
    templates(sql),
    messagesOf(sql, member.id),
    searchParams,
  ]);
  const owner = staff.role === "owner";
  const { standing, phone } = member;
  const receipt = payments.find((p) => String(p.id) === query.recibo && !p.voided);
  const sold = memberships.find((m) => String(m.id) === query.venta && !m.cancelledAt);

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
  const isNew = daysBetween(dayOf(member.since), today) <= 7;

  return (
    <>
      <Link className="back" href="/admin/clientes">
        Clientes
      </Link>

      {(receipt || sold) && (
        <div className="notice" role="status">
          <span>
            <strong>
              {receipt ? `Cobrado: ${pesos(receipt.amountCents)}.` : sold && `${sold.plan}: ${sold.priceCents > sold.paidCents ? "queda por cobrar" : "sin costo"}.`}
            </strong>{" "}
            {standing.until && standing.state !== "expired" && `Al día hasta el ${shortDay(standing.until)}.`}
          </span>
          <span className="group">
            {receipt && write("receipt", "Enviar recibo por WhatsApp", { monto: pesos(receipt.amountCents), plan: receipt.plan }, "btn")}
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
            {member.archived ? "Archivado" : <StandingWords standing={standing} owed={member.owed} />}
          </p>
          {standing.until && !member.archived && (
            <p className="soft">
              {standing.state === "expired" ? "Terminó" : "Hasta"} el {longDay(standing.until)} de {standing.until.slice(0, 4)}
            </p>
          )}
        </div>
        {!member.archived && (
          <div style={{ display: "grid", gap: 20, justifyItems: "start" }}>
            <Plates days={daysLeft(standing)} tone={toneOf(standing.state)} />
            <div className="group">
              <Link className="btn" href={`/admin/clientes/${member.id}/cobrar`}>
                {standing.state === "none" ? "Vender plan" : "Renovar"}
              </Link>
              <EntryButton id={member.id} />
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
          <div>
            <dt>Cliente desde</dt>
            <dd>{shortDay(dayOf(member.since))}</dd>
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
            Editar datos
          </Link>
          {reminder ? write(reminder, "Avisar por WhatsApp") : isNew && write("welcome", "Enviar bienvenida")}
          {phone && member.whatsappOk && !reminder && !isNew && (
            <a className="btn plain" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">
              Escribir por WhatsApp
            </a>
          )}
          {!member.whatsappOk && <span className="soft">No ha aceptado avisos por WhatsApp.</span>}
        </div>
      </section>

      <div className="two">
        <section>
          <div className="section-head">
            <h2>Membresías</h2>
          </div>
          {memberships.length === 0 ? (
            <div className="empty">
              <p>Todavía no ha comprado ningún plan.</p>
            </div>
          ) : (
            <ul className="rows">
              {memberships.map((m) => (
                <MembershipRow key={m.id} membership={m} member={member} owner={owner} />
              ))}
            </ul>
          )}
        </section>
        <section>
          <div className="section-head">
            <h2>Asistencia</h2>
          </div>
          <Visits days={days} today={today} last={member.lastVisit} />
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

      <section className="section">
        <div className="section-head">
          <h2>Pagos</h2>
        </div>
        {payments.length === 0 ? (
          <div className="empty">
            <p>Todavía no ha pagado nada.</p>
          </div>
        ) : (
          <ul className="rows">
            {payments.map((payment) => (
              <PaymentRow key={payment.id} payment={payment} owner={owner} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function MembershipRow({ membership: m, member, owner }: { membership: Membership; member: Member; owner: boolean }) {
  const owed = m.priceCents - m.paidCents;
  const row = (
    <>
      <span>
        <span className="name">{m.plan}</span>
        <span className="detail number">
          {span(m.startsOn, m.endsOn)}
        </span>
        {m.cancelledAt && <span className="detail">Anulada: {m.cancelReason}</span>}
      </span>
      <span className="end">
        <span className={m.priceCents > 0 ? "amount" : "soft"}>{m.imported ? "De tu lista anterior" : m.priceCents > 0 ? pesos(m.priceCents) : "Sin costo"}</span>
        {!m.cancelledAt && owed > 0 && (
          <Link className="link owes number" href={`/admin/clientes/${member.id}/cobrar?deuda=${m.id}`}>
            Cobrar {pesos(owed)}
          </Link>
        )}
      </span>
    </>
  );
  if (!owner || m.cancelledAt)
    return (
      <li>
        <div className={`row${m.cancelledAt ? " gone" : ""}`}>{row}</div>
      </li>
    );
  return (
    <li>
      <UnfoldRow
        label="Cambiar"
        about={`la membresía del ${shortDay(m.startsOn)}`}
        more={
          <>
            <Form action={changeEnd}>
              <input type="hidden" name="id" value={m.id} />
              <div className="pair">
                <Field label="Nueva fecha de vencimiento" name="endsOn" type="date" defaultValue={m.endsOn} min={m.startsOn} required />
                <Field label="Motivo" name="reason" placeholder="Viaje, lesión, cortesía" autoComplete="off" required />
              </div>
              <Submit className="btn plain">Cambiar fecha</Submit>
            </Form>
            <Form action={undoSale}>
              <input type="hidden" name="id" value={m.id} />
              <Field label="Motivo para anular" name="reason" hint={m.paidCents > 0 ? `También se anulan sus pagos: ${pesos(m.paidCents)}.` : undefined} autoComplete="off" required />
              <Submit className="btn danger" busy="Anulando…">
                Anular membresía
              </Submit>
            </Form>
          </>
        }
      >
        {row}
      </UnfoldRow>
    </li>
  );
}

function PaymentRow({ payment: p, owner }: { payment: Payment; owner: boolean }) {
  const row = (
    <>
      <span>
        <span className="number">{shortDay(p.day)}</span>
        <span className="detail">
          {p.plan}, {METHODS[p.method].toLowerCase()}
          {p.reference && ` ${p.reference}`}. Recibo {p.id}. Cobró {p.receivedBy}.
        </span>
        {p.voided && (
          <span className="detail">
            Anulado por {p.voided.by}: {p.voided.reason}
          </span>
        )}
      </span>
      <span className="amount">{pesos(p.amountCents)}</span>
    </>
  );
  if (!owner || p.voided)
    return (
      <li>
        <div className={`row${p.voided ? " gone" : ""}`}>{row}</div>
      </li>
    );
  return (
    <li>
      <UnfoldRow
        label="Anular"
        about={`el pago del ${shortDay(p.day)}`}
        more={
          <Form action={undoPayment}>
            <input type="hidden" name="id" value={p.id} />
            <Field label="Motivo" name="reason" hint="El pago queda tachado y deja de sumar en la caja." autoComplete="off" required />
            <Submit className="btn danger" busy="Anulando…">
              Anular pago
            </Submit>
          </Form>
        }
      >
        {row}
      </UnfoldRow>
    </li>
  );
}
