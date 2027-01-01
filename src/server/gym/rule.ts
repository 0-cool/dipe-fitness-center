/**
 * Something the person at the desk can read and fix. Anything else that fails is
 * a bug. `field` names the form field it is about, so the form can point at it.
 * `confirm` is what the button says when they may go ahead all the same.
 */
export class Rule extends Error {
  constructor(
    message: string,
    readonly field?: string,
    readonly confirm?: string,
  ) {
    super(message);
  }
}

export type Role = "owner" | "desk";
export type Staff = { id: number; name: string; username: string; role: Role };

/** Minutes the desk has to take back what it has just charged by mistake. */
export const SLIP = 15;

export function ownerOnly(staff: Staff) {
  if (staff.role !== "owner") throw new Rule("Solo el dueño puede hacer esto.");
}
