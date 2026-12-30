import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { database, NoDatabase } from "@/server/db";
import { savePlan, setPlanActive } from "@/server/gym/plans";
import { sitePrices } from "@/server/gym/prices";
import { openGym } from "./support/gym";

vi.mock("next/cache", () => ({ unstable_cache: (work: unknown) => work }));
vi.mock("@/server/db", async (original) => ({ ...(await original<object>()), database: vi.fn() }));

const written = [
  { name: "Inscripción", cents: 110_000 },
  { name: "Mensualidad", cents: 95_000 },
  { name: "Pago por día", cents: 10_000 },
];

describe("prices on the public site", () => {
  let gym: Awaited<ReturnType<typeof openGym>>;
  beforeEach(async () => {
    gym = await openGym();
    vi.mocked(database).mockResolvedValue(gym.db);
  });
  afterEach(() => vi.restoreAllMocks());

  it("are the enrolment, the month and the day, by the names the site gives them", async () => {
    expect(await sitePrices()).toEqual(written);
  });

  it("follow the plans: a new price shows, and what is no longer sold goes", async () => {
    const { db, owner, plans } = gym;
    await savePlan(db, owner, plans.Mensualidad, { name: "Mensualidad 2027", priceCents: 105_050, unit: "month", count: 1, joining: false });
    await setPlanActive(db, owner, plans["Pase por día"], false);
    expect(await sitePrices()).toEqual([written[0], { name: "Mensualidad", cents: 105_050 }]);
  });

  it("are not replaced by an offer added later, even a cheaper one", async () => {
    const { db, owner } = gym;
    await savePlan(db, owner, null, { name: "Mensualidad estudiante", priceCents: 70_000, unit: "month", count: 1, joining: false });
    await savePlan(db, owner, null, { name: "Inscripción de enero", priceCents: 50_000, unit: "month", count: 1, joining: true });
    expect(await sitePrices()).toEqual(written);
  });

  it("are the ones written in the site when there is no database, or it does not answer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(database).mockRejectedValue(new NoDatabase());
    expect(await sitePrices()).toEqual(written);
    expect(log).not.toHaveBeenCalled();
    vi.mocked(database).mockRejectedValue(new Error("ETIMEDOUT"));
    expect(await sitePrices()).toEqual(written);
    expect(log).toHaveBeenCalledOnce();
  });
});
