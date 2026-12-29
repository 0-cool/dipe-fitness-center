import Link from "next/link";
import { dayAndMonth, dayOf } from "@/lib/dates";
import { whatsappLink } from "@/lib/phone";
import { compose, reminderKind, type Due, type Templates } from "@/server/gym/messages";
import { StandingWords } from "./Standing";
import { WhatsApp } from "./WhatsApp";

/** Someone whose membership is ending, with the reminder ready to send. */
export function DueRow({ member, texts }: { member: Due; texts: Templates }) {
  const kind = reminderKind(member.standing);
  const body = kind && compose(texts, kind, member);
  return (
    <li>
      <div className="row">
        <span>
          <Link className="name" href={`/admin/clientes/${member.id}`}>
            {member.name}
          </Link>
          <br />
          <StandingWords standing={member.standing} owed={member.owed} />
          <span className="detail">
            {member.reminded ? `Avisado el ${dayAndMonth(dayOf(member.reminded))}` : member.plan}
          </span>
        </span>
        <span className="act">
          {!member.phone ? (
            <span className="detail">Sin teléfono</span>
          ) : !member.whatsappOk ? (
            <span className="detail">No acepta avisos</span>
          ) : (
            kind && body && (
              <WhatsApp href={whatsappLink(member.phone, body)} memberId={member.id} kind={kind} body={body} name={member.name}>
                {member.reminded ? "Avisar otra vez" : "Avisar"}
              </WhatsApp>
            )
          )}
        </span>
      </div>
    </li>
  );
}
