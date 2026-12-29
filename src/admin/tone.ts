import type { Standing } from "@/lib/membership";

/** How loudly a member's standing should speak. */
export type Tone = "ok" | "soon" | "bad" | "none";

export const toneOf = (state: Standing["state"]): Tone =>
  state === "active" || state === "paid" ? "ok" : state === "soon" || state === "today" ? "soon" : state === "expired" ? "bad" : "none";

/** Days to load on the bar: none once it has run out, or before it starts. */
export const daysLeft = ({ state, days }: Standing) => (state === "active" || state === "soon" ? days : 0);
