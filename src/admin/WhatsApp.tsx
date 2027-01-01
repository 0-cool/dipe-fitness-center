"use client";

import { startTransition } from "react";
import type { Kind } from "@/lib/templates";
import { noteMessage } from "./actions/desk";
import { attempt } from "./attempt";

/** Opens WhatsApp with the message written, and notes that it was sent so nobody is told twice. */
export function WhatsApp({ href, memberId, kind, body, className = "btn plain", children, name }: { href: string; memberId: number; kind: Kind; body: string; className?: string; children: React.ReactNode; name?: string }) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={name && `${String(children)} a ${name}`}
      onClick={() => startTransition(async () => void (await attempt(() => noteMessage(memberId, kind, body))))}
    >
      {children}
    </a>
  );
}
