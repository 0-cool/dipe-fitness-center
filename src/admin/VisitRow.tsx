import Link from "next/link";
import { timeOf } from "@/lib/dates";
import { mayTrain } from "@/lib/membership";
import type { Visit } from "@/server/gym/check-ins";
import { undoEntry } from "./actions/desk";
import { Form, Submit } from "./Form";

/** One entry: when, who, and whether an exception was made. */
export function VisitRow({ visit, undo }: { visit: Visit; undo: boolean }) {
  return (
    <li>
      <div className="row visit-row">
        <span className="soft number">{visit.at ? timeOf(visit.at) : "Sin hora"}</span>
        <span>
          <Link className="name" href={`/admin/clientes/${visit.memberId}`}>
            {visit.name}
          </Link>
          {visit.state !== null && !mayTrain({ state: visit.state }) && <span className="detail">Entró sin estar al día</span>}
        </span>
        {undo && visit.at && (
          <Form action={undoEntry} className="act">
            <input type="hidden" name="id" value={visit.id} />
            <Submit className="btn text faint" busy="Quitando…">
              Quitar<span className="sr-only"> la entrada de {visit.name}</span>
            </Submit>
          </Form>
        )}
      </div>
    </li>
  );
}
