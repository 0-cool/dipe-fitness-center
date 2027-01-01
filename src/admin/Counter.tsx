"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { pesos, toCents } from "@/lib/money";
import { capital, plain, sentence } from "@/lib/names";
import type { Reply } from "@/server/auth/session";
import type { Product } from "@/server/gym/products";
import type { Ticket } from "@/server/gym/sales";
import { sellAtCounter, takeBackSale } from "./actions/shop";
import { attempt } from "./attempt";
import { ClientPicker } from "./ClientPicker";
import { Field, Form, Submit } from "./Form";

/** Something on the ticket. With no product, it was written down with its price. */
type Entry = { key: string; productId: number | null; name: string; priceCents: number; quantity: number };

type Note = { title: string; detail?: string; wrong?: boolean; /** What was just sold, while it can be taken back. */ sold?: { id: number; entries: Entry[] } };

/** The most of one thing in a sale, as in server/gym/sales.ts. */
const PIECES = 99;

/**
 * Where everything but training is sold. One touch adds a product, clothes are
 * written down with their price, and saying how it was paid closes the sale. On
 * a client's own page, everything goes to their account.
 */
export function Counter({ products, before, clientId }: { products: Product[]; /** What has been written down other times. */ before: string[]; clientId?: number }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [busy, start] = useTransition();
  /** Names this ticket, so pressing twice, or again after an error, sells once. */
  const request = useRef("");
  const wrote = useRef(false);
  const payButton = useRef<HTMLButtonElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  const list = useId();

  // A piece just written down only needs to be paid. After selling, the buttons are gone and the answer takes their place.
  useEffect(() => {
    if (!wrote.current) return;
    wrote.current = false;
    payButton.current?.focus({ preventScroll: true });
  }, [entries]);
  useEffect(() => {
    if (note?.sold) said.current?.focus({ preventScroll: true });
  }, [note]);
  // On a long ticket, what was just added is at the end.
  useEffect(() => {
    if (rows.current) rows.current.scrollTop = rows.current.scrollHeight;
  }, [entries.length]);

  /** Products are taken as they are now: if one changes price meanwhile, so does the total. */
  const lines = entries.flatMap((entry): Entry[] => {
    if (entry.productId === null) return [entry];
    const product = products.find(({ id }) => id === entry.productId);
    return product ? [{ ...entry, name: product.name, priceCents: product.priceCents }] : [];
  });
  const total = lines.reduce((sum, line) => sum + line.quantity * line.priceCents, 0);

  const change = (next: Entry[]) => {
    request.current = crypto.randomUUID();
    setEntries(next);
    setNote(null);
    if (!next.length) setAsking(false);
  };

  /** One more of something. */
  const add = (entry: Entry) => {
    const same = entries.some(({ key }) => key === entry.key);
    change(same ? entries.map((e) => (e.key === entry.key ? { ...e, quantity: Math.min(PIECES, e.quantity + 1) } : e)) : [...entries, { ...entry, quantity: 1 }]);
  };
  /** One less. */
  const remove = (key: string) => change(entries.flatMap((e) => (e.key !== key ? [e] : e.quantity > 1 ? [{ ...e, quantity: e.quantity - 1 }] : [])));

  const write = async (_: Reply, form: FormData): Promise<Reply> => {
    const name = capital(sentence(String(form.get("name"))));
    const priceCents = toCents(String(form.get("price")));
    if (name.length < 2) return { error: "Escribe qué se vendió.", field: "name" };
    if (!priceCents) return { error: "Escribe un monto, como 410 o 1,500.50.", field: "price" };
    wrote.current = true;
    add({ key: `${plain(name)} ${priceCents}`, productId: null, name, priceCents, quantity: 1 });
    return { ok: "" };
  };

  const sell = (to: Ticket["to"]) => {
    if (busy) return;
    start(async () => {
      const ticket: Ticket = {
        requestId: request.current,
        lines: lines.map(({ productId, name, priceCents, quantity }) => (productId === null ? { name, priceCents, quantity } : { productId, priceCents, quantity })),
        to,
      };
      const result = await attempt(() => sellAtCounter(ticket));
      if ("error" in result) return setNote({ title: result.error, wrong: true });
      setEntries([]);
      setAsking(false);
      setNote({ title: result.title, detail: result.detail, sold: { id: result.id, entries } });
    });
  };

  /** What was sold goes back on the ticket, to put right whatever was wrong. */
  const takeBack = ({ id, entries }: NonNullable<Note["sold"]>) => {
    if (busy) return;
    start(async () => {
      const result = await attempt(() => takeBackSale(id));
      if ("error" in result) return setNote({ title: result.error, wrong: true });
      change(entries);
      setNote({ title: "Venta deshecha.", detail: "Corrige lo que haga falta y cóbrala otra vez, o vacíala." });
    });
  };

  return (
    <div className="counter">
      <div className="stand">
        {products.length > 0 && (
          <div className="goods" role="group" aria-label="Productos">
            {products.map(({ id, name, priceCents }) => {
              const quantity = entries.find(({ key }) => key === `#${id}`)?.quantity;
              return (
                <button key={id} type="button" onClick={() => add({ key: `#${id}`, productId: id, name, priceCents, quantity: 1 })}>
                  <strong>{name}</strong>
                  <span className="number">{pesos(priceCents)}</span>
                  {quantity && <b className="number">x{quantity}</b>}
                </button>
              );
            })}
          </div>
        )}

        <section>
          <h2>Ropa y otros</h2>
          <p className="hint">Para lo que cambia de precio. Se anota en esta venta y no se guarda como producto.</p>
          <Form action={write} clear>
            <div className="pair">
              <Field label="Qué se vendió" name="name" list={list} placeholder="Licra deportiva roja" maxLength={60} autoComplete="off" required />
              <Field label="Precio" name="price" inputMode="decimal" placeholder="410" autoComplete="off" required />
            </div>
            <datalist id={list}>
              {before.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <Submit className="btn plain">Añadir</Submit>
          </Form>
        </section>
      </div>

      <div className="ticket" data-open={lines.length > 0 || note !== null || undefined} data-asking={asking || undefined}>
        {lines.length > 0 && (
          <>
            <div className="ticket-head">
              <h2>Esta venta</h2>
              <strong className="number" aria-live="polite">
                {pesos(total)}
              </strong>
            </div>
            <ul ref={rows}>
              {lines.map((line) => (
                <li key={line.key}>
                  <span className="count number">
                    <button type="button" onClick={() => remove(line.key)}>
                      <span aria-hidden="true">−</span>
                      <span className="sr-only">Quitar {line.name}</span>
                    </button>
                    <b>{line.quantity}</b>
                    <button type="button" onClick={() => add(line)} disabled={line.quantity >= PIECES}>
                      <span aria-hidden="true">+</span>
                      <span className="sr-only">Añadir {line.name}</span>
                    </button>
                  </span>
                  <span>{line.name}</span>
                  <span className="number">{pesos(line.quantity * line.priceCents)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <div role="status">
          {note && (
            <p ref={said} tabIndex={-1} className={note.wrong ? "wrong" : undefined}>
              <strong>{note.title}</strong> {note.detail}
            </p>
          )}
        </div>
        {note?.sold && (
          <button type="button" className="btn text" onClick={() => takeBack(note.sold!)} disabled={busy}>
            Deshacer
          </button>
        )}
        {lines.length > 0 && (
          <>
            <div className="pay">
              <button type="button" ref={payButton} className="btn" onClick={() => sell(clientId === undefined ? "cash" : { memberId: clientId })} disabled={busy}>
                {busy ? "Guardando…" : clientId === undefined ? "Cobrar en efectivo" : "Descontar de su cuenta"}
              </button>
              {clientId === undefined && (
                <>
                  <button type="button" className="btn plain" onClick={() => sell("transfer")} disabled={busy}>
                    Transferencia
                  </button>
                  <button type="button" className="btn plain" onClick={() => sell("card")} disabled={busy}>
                    Tarjeta
                  </button>
                </>
              )}
            </div>
            <div className="group">
              {clientId === undefined && (
                <button type="button" className="btn text" aria-expanded={asking} onClick={() => setAsking(!asking)}>
                  A la cuenta de un cliente
                </button>
              )}
              <button type="button" className="btn text" onClick={() => change([])} disabled={busy}>
                Vaciar
              </button>
            </div>
          </>
        )}
        {asking && lines.length > 0 && <ClientPicker busy={busy} onPick={(memberId) => sell({ memberId })} />}
      </div>
    </div>
  );
}
