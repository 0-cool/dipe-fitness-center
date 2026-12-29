"use client";

import { useId, useState, type ReactNode } from "react";

/** A row of a list with a button at its end that opens what can be changed about it. */
export function UnfoldRow({ className = "row", label, about, children, more }: { className?: string; label: string; about: string; children: ReactNode; more: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className={`${className} unfolds`}>
        {children}
        <button type="button" className="btn text" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? "Cerrar" : label}
          <span className="sr-only"> {about}</span>
        </button>
      </div>
      <div id={id} className="unfolded" hidden={!open}>
        {open && more}
      </div>
    </>
  );
}
