"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type KeyboardEvent, type RefObject } from "react";
import type { Found } from "@/app/(admin)/admin/buscar/route";
import { chargeDay, markEntry, notePhone, takeBackDay, type Outcome } from "./actions/desk";
import { Check, Field, Form, Submit } from "./Form";
import { Plates } from "./Plates";

/**
 * The front desk's main tool: type a name, a phone or a client number, press
 * Enter, and see in one glance whether the person may train or has to pay. A
 * card reader that types the number works too.
 */
export function CheckIn() {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [at, setAt] = useState(-1);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** Words under the box: something that failed, or a charge just taken back. */
  const [note, setNote] = useState<{ text: string; wrong: boolean } | null>(null);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const turn = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Names one arrival, so pressing twice, or again after an error, charges once. */
  const request = useRef("");

  const chargeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Enter finds the person, and Enter again charges their day: the button takes the
  // focus once it can be pressed, but never from someone already typing the next name.
  useEffect(() => {
    if (!busy && !input.current?.value) chargeButton.current?.focus();
  }, [busy, outcome]);

  /** Looks people up. Returns null when a newer search has already taken its place. */
  const search = async (query: string): Promise<Found[] | null> => {
    clearTimeout(timer.current);
    const mine = ++turn.current;
    if (!query.trim()) {
      setFound(null);
      return null;
    }
    try {
      const response = await fetch(`/admin/buscar?q=${encodeURIComponent(query)}`);
      // The session ended: the server answered with the sign-in page.
      if (response.redirected) return void location.reload(), null;
      if (!response.ok) throw new Error(String(response.status));
      const people = (await response.json()) as Found[];
      if (mine !== turn.current) return null;
      setFound(people);
      setAt(-1);
      return people;
    } catch {
      if (mine === turn.current) {
        setFound(null);
        setNote({ text: "No se pudo buscar. Revisa la conexión y prueba otra vez.", wrong: true });
      }
      return null;
    }
  };

  const type = (value: string) => {
    setText(value);
    setOutcome(null);
    setNote(null);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void search(value), 160);
  };

  const run = (work: () => Promise<Outcome | { error: string }>) => {
    if (busy) return;
    start(async () => {
      const result = await work();
      if ("error" in result) return setNote({ text: result.error, wrong: true });
      setNote(null);
      setOutcome(result);
      turn.current++;
      setText("");
      setFound(null);
      setAt(-1);
      input.current?.focus();
    });
  };

  const mark = (id: number, force = false) => {
    if (!force) request.current = crypto.randomUUID();
    run(() => markEntry(id, force));
  };
  const charge = (id: number, owe: boolean) => run(() => chargeDay(id, request.current, owe));
  const takeBack = (sale: number) => {
    if (busy) return;
    start(async () => {
      const result = await takeBackDay(sale);
      if ("error" in result) return setNote({ text: result.error, wrong: true });
      setOutcome(null);
      setNote({ text: "Deshecho: se quitaron el cobro y la entrada.", wrong: false });
      input.current?.focus();
    });
  };

  const press = async (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!found?.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setAt((now) => (now === -1 && step === -1 ? found.length - 1 : (now + step + found.length) % found.length));
    } else if (event.key === "Escape") {
      type("");
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = found?.[at];
      if (chosen) return mark(chosen.id);
      // Straight in only when there is no doubt who it is.
      const people = await search(text);
      const number = Number(text.trim().replace(/^#/, ""));
      const sure = people?.find((p) => p.id === number) ?? (people?.length === 1 ? people[0] : null);
      if (sure) mark(sure.id);
      else if (people?.length) setAt(0);
    }
  };

  /** Whoever starts typing a name while a button has the focus means the box. */
  const typeAnywhere = (event: KeyboardEvent) => {
    const onButton = event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement;
    if (onButton && /^[\p{L}\d]$/u.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) input.current?.focus();
  };

  const open = found !== null && found.length > 0;
  return (
    <div onKeyDown={typeAnywhere}>
      <div className="finder">
        <label htmlFor="quien">¿Quién llega?</label>
        <input
          id="quien"
          ref={input}
          value={text}
          onChange={(event) => type(event.target.value)}
          onKeyDown={press}
          placeholder="Nombre, teléfono o número"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          autoFocus
          role="combobox"
          aria-expanded={open}
          aria-controls="encontrados"
          aria-autocomplete="list"
          aria-describedby="quien-ayuda"
          aria-activedescendant={open && at >= 0 ? `cliente-${found[at].id}` : undefined}
        />
        <p id="quien-ayuda" className="sr-only">
          Al elegir a alguien se marca su entrada. Si paga por día, primero se le cobra.
        </p>
        {open && (
          <ul id="encontrados" role="listbox" aria-label="Clientes encontrados">
            {found.map((person, i) => (
              <li key={person.id} id={`cliente-${person.id}`} role="option" aria-selected={i === at} onClick={() => mark(person.id)} onMouseMove={() => setAt(i)}>
                <span className="soft number">{person.id}</span>
                <strong>{person.name}</strong>
                <span className="standing" data-tone={person.tone}>
                  {person.standing}
                </span>
                <span className="mark" aria-hidden="true">
                  {person.ready ? "Marcar entrada" : "Atender"}
                </span>
              </li>
            ))}
          </ul>
        )}
        {found?.length === 0 && (
          <div className="message">
            No hay nadie con «{text.trim()}».{" "}
            <Link className="link" href={`/admin/clientes/nuevo?nombre=${encodeURIComponent(/\d/.test(text) ? "" : text.trim())}`}>
              Registrar cliente nuevo
            </Link>
          </div>
        )}
      </div>
      <div role="status" aria-live="assertive">
        {note && (
          <p className={note.wrong ? "wrong" : "done"} style={{ marginTop: 14 }}>
            {note.text}
          </p>
        )}
        {outcome && (
          <Result
            key={`${outcome.id}-${outcome.result}`}
            outcome={outcome}
            busy={busy}
            letIn={() => mark(outcome.id, true)}
            charge={(owe) => charge(outcome.id, owe)}
            takeBack={takeBack}
            chargeButton={chargeButton}
          />
        )}
      </div>
    </div>
  );
}

type Actions = { letIn: () => void; charge: (owe: boolean) => void; takeBack: (sale: number) => void; chargeButton: RefObject<HTMLButtonElement | null> };

function Result({ outcome, busy, letIn, charge, takeBack, chargeButton }: { outcome: Outcome; busy: boolean } & Actions) {
  const { id, name, result, lines, notes, tone, days, day, month, usual, undo, askPhone } = outcome;
  const stopped = result === "stopped";
  const dayButton = day && (
    <button type="button" ref={usual === "day" ? chargeButton : undefined} className={usual === "day" ? "btn" : "btn plain"} onClick={() => charge(false)} disabled={busy}>
      {busy ? "Guardando…" : day}
    </button>
  );
  const monthLink = month && (
    <Link className={usual === "month" ? "btn" : "btn plain"} href={`/admin/clientes/${id}/cobrar`}>
      {month}
    </Link>
  );
  return (
    <div className="outcome" data-tone={tone}>
      <div>
        <h2>{name}</h2>
        {lines.map((line) => (
          <p key={line} className="number">
            {line}
          </p>
        ))}
        {notes && <p className="note">{notes}</p>}
      </div>
      {days !== null && <Plates days={days} tone={tone} />}
      <div className="group">
        {usual === "day" ? [dayButton, monthLink].map((b, i) => b && <span key={i}>{b}</span>) : [monthLink, dayButton].map((b, i) => b && <span key={i}>{b}</span>)}
        {stopped && day && usual === "day" && (
          <Link className="btn text" href={`/admin/clientes/${id}/cobrar?plan=dia`}>
            Otra forma de pago
          </Link>
        )}
        {stopped &&
          (usual === "day" && day ? (
            <button type="button" className="btn text" onClick={() => charge(true)} disabled={busy}>
              Queda debiendo el día
            </button>
          ) : (
            <button type="button" className="btn text" onClick={letIn} disabled={busy}>
              Dejar entrar igual
            </button>
          ))}
        {undo !== null && (
          <button type="button" className="btn text" onClick={() => takeBack(undo)} disabled={busy}>
            Deshacer
          </button>
        )}
        <Link className="btn text" href={`/admin/clientes/${id}`}>
          Ver ficha
        </Link>
      </div>
      {askPhone && (
        <Form action={notePhone} className="ask" once>
          <input type="hidden" name="id" value={id} />
          <Field label="Pídele su teléfono: no está en la lista" name="phone" type="tel" inputMode="tel" placeholder="809-555-0123" autoComplete="off" required />
          <Check label="Acepta recibir avisos por WhatsApp" name="whatsapp" />
          <Submit className="btn plain">Guardar teléfono</Submit>
        </Form>
      )}
    </div>
  );
}
