"use client";

import { useState, useTransition } from "react";
import { markEntry, type Outcome } from "./actions/desk";

/** Marks an entry from the client's own page. */
export function EntryButton({ id }: { id: number }) {
  const [outcome, setOutcome] = useState<Outcome | { error: string } | null>(null);
  const [busy, start] = useTransition();
  const mark = (force: boolean) => start(async () => setOutcome(await markEntry(id, force)));
  const stopped = outcome && "result" in outcome && outcome.result === "stopped";
  return (
    <>
      <button type="button" className="btn plain" disabled={busy} onClick={() => mark(Boolean(stopped))}>
        {stopped ? "Dejar entrar igual" : "Marcar entrada"}
      </button>
      <span role="status" className={outcome && "error" in outcome ? "wrong" : "soft"} style={{ flexBasis: "100%" }}>
        {outcome && ("error" in outcome ? outcome.error : outcome.lines[0])}
      </span>
    </>
  );
}
