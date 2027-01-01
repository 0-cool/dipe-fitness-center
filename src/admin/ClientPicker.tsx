"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Found } from "@/app/(admin)/admin/buscar/route";
import { pesos } from "@/lib/money";
import { findClients } from "./find";

/** Finds a client by name, phone or number, to put something on their account. */
export function ClientPicker({ busy, onPick }: { busy: boolean; onPick: (id: number) => void }) {
  const [found, setFound] = useState<Found[] | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();

  useEffect(() => () => clearTimeout(timer.current), []);

  const search = async (text: string) => {
    const mine = ++turn.current;
    try {
      const people = text.trim() ? await findClients(text) : null;
      if (mine !== turn.current) return;
      setFound(people);
      setFailed(false);
    } catch {
      if (mine === turn.current) setFailed(true);
    }
  };

  return (
    <div className="picker">
      <div className="field">
        <label htmlFor={id}>¿A la cuenta de quién?</label>
        <input
          id={id}
          onChange={({ target }) => {
            clearTimeout(timer.current);
            timer.current = setTimeout(() => void search(target.value), 160);
          }}
          placeholder="Nombre, teléfono o número"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
        />
      </div>
      <div role="status">
        {failed && <p className="wrong">No se pudo buscar. Revisa la conexión y prueba otra vez.</p>}
        {!failed && found?.length === 0 && <p>No hay nadie con ese nombre.</p>}
      </div>
      {!failed && found !== null && found.length > 0 && (
        <ul>
          {found.slice(0, 6).map((person) => (
            <li key={person.id}>
              <button type="button" disabled={busy} onClick={() => onPick(person.id)}>
                <span className="number">{person.id}</span>
                <strong>{person.name}</strong>
                {person.balance !== 0 && <span className="number">{person.balance > 0 ? `${pesos(person.balance)} en su fondo` : `Debe ${pesos(-person.balance)}`}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
