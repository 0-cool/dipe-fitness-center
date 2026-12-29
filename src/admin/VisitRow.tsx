import Link from "next/link";
import { timeOf } from "@/lib/dates";
import type { Visit } from "@/server/gym/check-ins";
import { undoEntry } from "./actions/desk";
import { Form, Submit } from "./Form";

/** One entry: when, who, and whether an exception was made. */
export function VisitRow({ visit, undo }: { visit: Visit; undo: boolean }) {
  return (
    <li>
      <div className="row visit-row">
        <span className="soft number">{timeOf(visit.at)}</span>
        <span>
          <Link className="name" href={`/admin/clientes/${visit.memberId}`}>
            {visit.name}
          </Link>
          {["expired", "none", "upcoming"].includes(visit.state) && <span className="detail">Entró sin estar al día</span>}
        </span>
        {undo && (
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
