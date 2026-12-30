import { pesos } from "@/lib/money";
import { isDayPass, type Length } from "@/lib/membership";
import type { Database, Sql } from "../db";
import { record } from "./log";
import { Rule, ownerOnly, type Staff } from "./rule";

/** `joining` marks what people buy the first time, like the enrolment. */
export type Plan = Length & { id: number; name: string; priceCents: number; joining: boolean; active: boolean };
export type PlanInput = Length & Pick<Plan, "name" | "priceCents" | "joining">;

type Raw = Length & { id: number; name: string; price_cents: number; joining: boolean; active: boolean };
const toPlan = ({ price_cents, ...rest }: Raw): Plan => ({ ...rest, priceCents: price_cents });

export const listPlans = async (sql: Sql, { active }: { active: boolean }) =>
  (
    await sql<Raw>`
      select id, name, price_cents, unit, count, joining, active from plans where active or not ${active}::boolean
      order by active desc, joining desc, array_position(array['month', 'week', 'day'], unit), count, price_cents, id`
  ).map(toPlan);

/** The usual plan of a kind is the first one the gym had. The ones it adds later are offers and exceptions. */
const usual = (plans: Plan[], kind: (plan: Plan) => boolean) =>
  plans.filter((plan) => plan.active && kind(plan)).reduce<Plan | null>((first, plan) => (first && first.id < plan.id ? first : plan), null);

/** What people pay to sign up. */
export const joiningPlan = (plans: Plan[]) => usual(plans, (plan) => plan.joining);
/** The month most people renew. */
export const monthPlan = (plans: Plan[]) => usual(plans, (plan) => !plan.joining && plan.unit === "month" && plan.count === 1);
/** What a single day costs, if the gym sells days. */
export const dayPlan = (plans: Plan[]) => usual(plans, isDayPass);

const taken = (error: unknown) => (error as { constraint?: string }).constraint === "plans_name";

export async function savePlan(db: Database, staff: Staff, id: number | null, input: PlanInput): Promise<void> {
  ownerOnly(staff);
  try {
    await db.transaction(async (sql) => {
      if (id === null) {
        await sql`insert into plans (name, price_cents, unit, count, joining) values (${input.name}, ${input.priceCents}, ${input.unit}, ${input.count}, ${input.joining})`;
        await record(sql, staff, "Plan nuevo", `${input.name}, ${pesos(input.priceCents)}`);
        return;
      }
      const [before] = await sql<Raw>`select id, name, price_cents, unit, count, joining, active from plans where id = ${id} for update`;
      if (!before) throw new Rule("Ese plan no existe.");
      await sql`update plans set name = ${input.name}, price_cents = ${input.priceCents}, unit = ${input.unit}, count = ${input.count}, joining = ${input.joining}
        where id = ${id}`;
      await record(sql, staff, "Plan cambiado", `Ahora ${input.name}, ${pesos(input.priceCents)}. Antes ${before.name}, ${pesos(before.price_cents)}`);
    });
  } catch (error) {
    if (taken(error)) throw new Rule(`Ya hay un plan llamado ${input.name}.`);
    throw error;
  }
}

/** A retired plan is no longer sold. Memberships already sold with it go on as they were. */
export async function setPlanActive(db: Database, staff: Staff, id: number, active: boolean): Promise<void> {
  ownerOnly(staff);
  try {
    await db.transaction(async (sql) => {
      const [plan] = await sql<{ name: string }>`update plans set active = ${active} where id = ${id} returning name`;
      if (!plan) throw new Rule("Ese plan no existe.");
      await record(sql, staff, active ? "Plan activado" : "Plan retirado", plan.name);
    });
  } catch (error) {
    if (taken(error)) throw new Rule("Ya hay otro plan activo con ese nombre.");
    throw error;
  }
}
