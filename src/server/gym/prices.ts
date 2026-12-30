import "server-only";
import { unstable_cache } from "next/cache";
import { GYM } from "@/content/gym";
import { database, NoDatabase } from "../db";
import { dayPlan, joiningPlan, listPlans, monthPlan, type Plan } from "./plans";

/** A price as visitors read it. */
export type Price = { name: string; cents: number };

const PLAN = { joining: joiningPlan, month: monthPlan, day: dayPlan };

/** The plans whose price is on the public site, in the order it shows them. */
export const plansOnSite = (plans: Plan[]) =>
  GYM.prices.flatMap(({ kind, name }) => {
    const plan = PLAN[kind](plans);
    return plan ? [{ name, plan }] : [];
  });

/** The page is drawn once and kept. This makes it try again in five minutes instead. */
const tryAgainSoon = unstable_cache(async () => null, ["prices"], { revalidate: 300 });

/**
 * What the public site charges: the plans on sale, so the gym changes a price
 * in one place. The site has to work without a database, so when there is none
 * it shows the prices written in content/gym.ts.
 */
export async function sitePrices(): Promise<Price[]> {
  try {
    const { sql } = await database();
    const shown = plansOnSite(await listPlans(sql, { active: true }));
    if (shown.length > 0) return shown.map(({ name, plan }) => ({ name, cents: plan.priceCents }));
  } catch (error) {
    if (!(error instanceof NoDatabase)) console.error("The site shows the prices in content/gym.ts: the database does not answer", error);
  }
  await tryAgainSoon();
  return GYM.prices.map(({ name, pesos }) => ({ name, cents: pesos * 100 }));
}
