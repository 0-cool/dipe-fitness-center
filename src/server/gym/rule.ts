/**
 * Something the person at the desk can read and fix. Anything else that fails is
 * a bug. `field` names the form field it is about, so the form can point at it.
 */
export class Rule extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

export type Role = "owner" | "desk";
export type Staff = { id: number; name: string; username: string; role: Role };

export function ownerOnly(staff: Staff) {
  if (staff.role !== "owner") throw new Rule("Solo el dueño puede hacer esto.");
}
