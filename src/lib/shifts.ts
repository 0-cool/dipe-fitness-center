/** When someone usually comes: the gym opens mornings and afternoons, with different people at the desk. */
export const SHIFTS = { am: "Mañana", pm: "Tarde" } as const;
export type Shift = keyof typeof SHIFTS;
export const isShift = (value: unknown): value is Shift => typeof value === "string" && Object.hasOwn(SHIFTS, value);
