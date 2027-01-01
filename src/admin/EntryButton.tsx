"use client";

import { useRef, useState, useTransition } from "react";
import { chargeDay, markEntry, type Outcome } from "./actions/desk";
import { attempt, type Failed } from "./attempt";

/** Marks an entry from the client's own page, charging the day when that is what they need. */
export function EntryButton({ id, main = false }: { id: number; /** Whether it is what the page is mostly opened for. */ main?: boolean }) {
  const [outcome, setOutcome] = useState<Outcome | Failed | null>(null);
  const [busy, start] = useTransition();
  const request = useRef("");
  const run = (work: () => Promise<Outcome | Failed>) => start(async () => setOutcome(await attempt(work)));
  const mark = (force: boolean) => {
    if (!force) request.current = crypto.randomUUID();
    run(() => markEntry(id, force));
  };
  const look = main ? "btn" : "btn plain";
  const stopped = outcome && "result" in outcome && outcome.result === "stopped" ? outcome : null;
  return (
    <>
      {stopped ? (
        <>
          {stopped.day && (
            <button type="button" className={look} disabled={busy} onClick={() => run(() => chargeDay(id, request.current, false))}>
              {stopped.day}
            </button>
          )}
          {(stopped.usual === "month" || !stopped.day) && (
            <button type="button" className="btn text" disabled={busy} onClick={() => mark(true)}>
              Dejar entrar igual
            </button>
          )}
        </>
      ) : (
        <button type="button" className={look} disabled={busy} onClick={() => mark(false)}>
          Marcar entrada
        </button>
      )}
      <span role="status" className={outcome && "error" in outcome ? "wrong" : "soft"} style={{ flexBasis: "100%", order: 1 }}>
        {outcome && ("error" in outcome ? outcome.error : outcome.lines[0])}
      </span>
    </>
  );
}
