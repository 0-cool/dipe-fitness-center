import { describe, expect, it } from "vitest";
import { addMonths, dayOf, isDay, shortDay, span, timeOf, today } from "@/lib/dates";
import { inWords, lastDay, mayTrain, nextStart, standing, type Unit } from "@/lib/membership";
import { pesos, toCents, toField } from "@/lib/money";
import { findPhone, showPhone, toPhone, whatsappLink } from "@/lib/phone";
import { DEFAULT_TEMPLATES, fill, unknownBlanks } from "@/lib/templates";
import { standingFrom as standingWith, type Period } from "@/server/gym/standing";

describe("days", () => {
  it("counts days by the clock of Santo Domingo, not the server's", () => {
    expect(today(new Date("2026-12-30T03:59:00Z"))).toBe("2026-12-29");
    expect(today(new Date("2026-12-30T04:00:00Z"))).toBe("2026-12-30");
    expect(dayOf(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12-31");
    expect(timeOf(new Date("2026-12-29T22:05:00Z"))).toBe("6:05 p.m.");
  });

  it("knows a real day from a made-up one", () => {
    expect(isDay("2028-02-29")).toBe(true);
    for (const wrong of ["2027-02-29", "2027-13-01", "2027-1-1", "ayer", "", null, 5]) expect(isDay(wrong)).toBe(false);
  });

  it("keeps the day of the month, or the last one there is", () => {
    expect(addMonths("2026-12-29", 1)).toBe("2027-01-29");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-02-28", 1, 31)).toBe("2027-03-31");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonths("2026-12-29", -5)).toBe("2026-07-29");
  });

  it("writes them as people do here", () => {
    expect(shortDay("2026-12-29")).toBe("29 dic 2026");
    expect(shortDay("2026-05-01")).toBe("1 may 2026");
    expect([span("2026-11-27", "2026-12-27"), span("2026-12-27", "2027-01-27")]).toEqual(["27 nov al 27 dic 2026", "27 dic 2026 al 27 ene 2027"]);
  });
});

describe("memberships", () => {
  it("ends on the day the next payment is due", () => {
    expect(lastDay("2026-12-29", { unit: "month", count: 1 })).toBe("2027-01-29");
    expect(lastDay("2026-12-29", { unit: "month", count: 12 })).toBe("2027-12-29");
    expect(lastDay("2026-12-29", { unit: "week", count: 2 })).toBe("2027-01-12");
  });

  it("makes a day pass good for that day only", () => {
    expect(lastDay("2026-12-29", { unit: "day", count: 1 })).toBe("2026-12-29");
    expect(lastDay("2026-12-29", { unit: "day", count: 15 })).toBe("2027-01-12");
  });

  it("never takes days from someone who pays early", () => {
    const after = (endsOn: string, unit: Unit) => nextStart({ endsOn, unit, anchor: 1 }, "2026-12-29");
    expect(after("2027-01-05", "month")).toBe("2027-01-05");
    expect(after("2026-12-29", "month")).toBe("2026-12-29");
    expect(after("2026-12-20", "month")).toBe("2026-12-29");
    // Days are counted one by one: the last one is already used, so the next plan starts the day after.
    expect(after("2027-01-05", "day")).toBe("2027-01-06");
    expect(after("2026-12-29", "day")).toBe("2026-12-30");
    expect(after("2026-12-28", "day")).toBe("2026-12-29");
    expect(nextStart(null, "2026-12-29")).toBe("2026-12-29");
  });

  it("says where a member stands", () => {
    const at = (until: string, from = "2026-11-01") => standing(from, until, "2026-12-29");
    const words = (until: string, from?: string) => inWords(at(until, from));
    expect(words("2027-01-15")).toBe("Le quedan 17 días");
    expect(words("2027-01-03")).toBe("Vence en 5 días");
    expect(words("2026-12-30")).toBe("Vence mañana");
    expect(words("2026-12-29")).toBe("Vence hoy");
    expect(words("2026-12-28")).toBe("Venció ayer");
    expect(words("2026-12-19")).toBe("Vencida hace 10 días");
    expect(words("2027-02-01", "2027-01-01")).toBe("Empieza en 3 días");
    expect(inWords(standing(null, null, "2026-12-29"))).toBe("Sin plan");
    expect(mayTrain(at("2026-12-29"))).toBe(true);
    expect(mayTrain(at("2026-12-28"))).toBe(false);
    expect(mayTrain(at("2027-02-01", "2027-01-01"))).toBe(false);
  });

  it("adds up memberships that follow one another, but not across a gap", () => {
    const now = "2026-12-29";
    const standingFrom = (periods: Period[], day: string) => standingWith(periods, { byDay: false, dayPaid: false }, day);
    expect(standingFrom([], now).state).toBe("none");
    expect(standingFrom([["2026-12-01", "2027-01-01"], ["2027-01-01", "2027-02-01"]], now).until).toBe("2027-02-01");
    expect(standingFrom([["2026-12-15", "2026-12-29"], ["2026-12-30", "2027-01-13"]], now).until).toBe("2027-01-13");
    expect(standingFrom([["2026-12-01", "2027-01-01"], ["2027-01-20", "2027-02-20"]], now).until).toBe("2027-01-01");
    expect(standingFrom([["2026-10-01", "2026-11-01"], ["2026-11-05", "2026-12-05"]], now)).toEqual({ state: "expired", until: "2026-12-05", days: 24 });
  });

  it("counts a day pass only today, and only for whoever has nothing running", () => {
    const now = "2026-12-29";
    const running: Period[] = [["2026-12-01", "2027-01-01"]];
    const over: Period[] = [["2026-10-01", "2026-11-01"]];
    const next: Period[] = [["2027-01-04", "2027-02-04"]];
    const state = (periods: Period[], byDay: boolean, dayPaid: boolean) => standingWith(periods, { byDay, dayPaid }, now).state;
    expect([state([], true, false), state([], true, true), state(over, false, true), state(over, true, false), state(over, false, false)]).toEqual(["daily", "paid", "paid", "daily", "expired"]);
    expect([state(running, true, true), state(next, true, true), state(next, true, false)]).toEqual(["soon", "paid", "upcoming"]);
    expect(standingWith(over, { byDay: false, dayPaid: true }, now)).toEqual({ state: "paid", until: now, days: 0 });
    expect(["paid", "daily", "upcoming"].map((s) => mayTrain({ state: s as "paid" }))).toEqual([true, false, false]);
  });
});

describe("money and phones", () => {
  it("reads amounts as people type them, and refuses what is not one", () => {
    expect(["1500", "1,500", "RD$ 1,500.50", "$0.5"].map(toCents)).toEqual([150_000, 150_000, 150_050, 50]);
    for (const wrong of ["", "1.500,00", "15,00", "-5", "mil", "1e3", "99999999999"]) expect(toCents(wrong)).toBeNull();
    expect([pesos(150_000), pesos(150_050), pesos(123_456_700), pesos(-5_000)]).toEqual(["RD$1,500", "RD$1,500.50", "RD$1,234,567", "-RD$50"]);
    expect([toField(150_000), toField(150_050)]).toEqual(["1500", "1500.50"]);
  });

  it("keeps phones the way WhatsApp needs them", () => {
    expect(["829-909-3106", "(829) 909 3106", "1 829 909 3106", "+1 829 909 3106"].map(toPhone)).toEqual(Array(4).fill("18299093106"));
    expect(toPhone("+34 612 345 678")).toBe("34612345678");
    for (const wrong of ["909-3106", "", "612 345 678", "+123"]) expect(toPhone(wrong)).toBeNull();
    expect(["809-555-0101 / 829-555-0102", "8095550101 y 8295550102", "tel. (809) 555 0101 (mamá)", "80955501018295550102", "no tiene"].map(findPhone)).toEqual(["18095550101", "18095550101", "18095550101", null, null]);
    expect(showPhone("18299093106")).toBe("829-909-3106");
    expect(whatsappLink("18299093106", "Hola, ¿qué tal?")).toBe("https://wa.me/18299093106?text=Hola%2C%20%C2%BFqu%C3%A9%20tal%3F");
  });
});

describe("messages", () => {
  it("fills in what it knows and leaves no holes", () => {
    expect(fill(DEFAULT_TEMPLATES.soon, { nombre: "Ana", fecha: "3 ene 2027", cuando: "en 5 días" })).toContain("Hola, Ana. Tu mensualidad en DIPE vence el 3 ene 2027 (en 5 días).");
    expect(fill("Hola, {nombre}. Hasta {fecha}.", { nombre: "Ana" })).toBe("Hola, Ana. Hasta.");
    expect(fill("{constructor}{toString}ok", {})).toBe("ok");
  });

  it("catches a blank that does not exist, and ships none", () => {
    expect(unknownBlanks("Hola {nombre}, vence el {fehca}")).toEqual(["fehca"]);
    expect(Object.values(DEFAULT_TEMPLATES).flatMap(unknownBlanks)).toEqual([]);
  });
});
