import type { ReactNode } from "react";
import { GYM } from "@/content/gym";

/** The screens outside the admin: signing in and setting up. */
export function Door({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <main className={`admin door${wide ? " wide" : ""}`}>
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG gains nothing from the image optimizer */}
        <img src="/brand/dipe-logo-white.svg" width={720} height={302} alt={GYM.name} />
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
