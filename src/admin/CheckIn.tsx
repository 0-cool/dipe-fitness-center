"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import type { Found } from "@/app/(admin)/admin/buscar/route";
import { markEntry, type Outcome } from "./actions/desk";
import { Plates } from "./Plates";

/**
 * The front desk's main tool: type a name, a phone or a member number, press
 * Enter, and see in one glance whether the person may train. A card reader that
 * types the number works too.
 */
export function CheckIn() {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [at, setAt] = useState(-1);
  const [outcome, setOutcome] = useState<Outcome | { error: string } | null>(null);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const turn = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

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
        setOutcome({ error: "No se pudo buscar. Revisa la conexión y prueba otra vez." });
      }
      return null;
    }
  };

  const type = (value: string) => {
    setText(value);
    setOutcome(null);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void search(value), 160);
  };

  const mark = (id: number, force = false) => {
    if (busy) return;
    start(async () => {
      const result = await markEntry(id, force);
      setOutcome(result);
      if ("error" in result) return;
      turn.current++;
      setText("");
      setFound(null);
      setAt(-1);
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

  const open = found !== null && found.length > 0;
  return (
    <div>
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
          Al elegir a alguien se marca su entrada.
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
                  Marcar entrada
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
        {outcome && ("error" in outcome ? <p className="wrong" style={{ marginTop: 14 }}>{outcome.error}</p> : <Result outcome={outcome} busy={busy} letIn={() => mark(outcome.id, true)} />)}
      </div>
    </div>
  );
}

function Result({ outcome, busy, letIn }: { outcome: Outcome; busy: boolean; letIn: () => void }) {
  const { id, name, result, lines, tone, days, renew } = outcome;
  return (
    <div className="outcome" data-tone={tone}>
      <div>
        <h2>{name}</h2>
        {lines.map((line) => (
          <p key={line} className="number">
            {line}
          </p>
        ))}
      </div>
      <Plates days={days} tone={tone} />
      <div className="group">
        {renew && (
          <Link className="btn" href={`/admin/clientes/${id}/cobrar`}>
            Renovar
          </Link>
        )}
        {result === "stopped" && (
          <button type="button" className="btn plain" onClick={letIn} disabled={busy}>
            Dejar entrar igual
          </button>
        )}
        <Link className="btn text" href={`/admin/clientes/${id}`}>
          Ver ficha
        </Link>
      </div>
    </div>
  );
}
