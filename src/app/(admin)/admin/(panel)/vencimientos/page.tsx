import type { Metadata } from "next";
import { DueRow } from "@/admin/DueRow";
import { SOON } from "@/lib/membership";
import { enter } from "@/server/auth/session";
import { dueMembers, templates, type Due } from "@/server/gym/messages";

export const metadata: Metadata = { title: "Vencimientos" };

const BEHIND = 30;

export default async function DueList() {
  const { sql, today } = await enter();
  const [due, texts] = await Promise.all([dueMembers(sql, today, { ahead: SOON, behind: BEHIND }), templates(sql)]);
  const groups: { title: string; people: Due[]; nobody: string }[] = [
    { title: "Vencen hoy", people: due.today, nobody: "Nadie vence hoy." },
    { title: `Vencen en los próximos ${SOON} días`, people: due.ahead, nobody: "Nadie vence en estos días." },
    { title: `Vencieron en los últimos ${BEHIND} días`, people: due.behind, nobody: "Nadie se ha quedado sin renovar." },
  ];
  return (
    <>
      <div className="head">
        <div>
          <h1>Vencimientos</h1>
          <p>«Avisar» abre WhatsApp con el mensaje escrito. Tú solo tocas enviar.</p>
        </div>
      </div>
      {groups.map(({ title, people, nobody }) => (
        <section key={title}>
          <div className="section-head">
            <h2>{title}</h2>
            {people.length > 0 && <span className="soft number">{people.length}</span>}
          </div>
          {people.length === 0 ? (
            <div className="empty">
              <p>{nobody}</p>
            </div>
          ) : (
            <ul className="rows">
              {people.map((member) => (
                <DueRow key={member.id} member={member} texts={texts} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
