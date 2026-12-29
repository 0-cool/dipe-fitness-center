import { expect, it } from "vitest";
import { almostSame, plain, properName, sentence } from "@/lib/names";

it("writes names as names, and leaves alone the ones already written well", () => {
  expect(["ANA PÉREZ", "ROSA DE LA CRUZ ", "JOSÉ  ÁNGEL PEÑA", "MARÍA-JOSÉ O'NEIL", "Ana McDonald", "DE LA CRUZ ANA"].map(properName)).toEqual([
    "Ana Pérez", "Rosa de la Cruz", "José Ángel Peña", "María-José O'Neil", "Ana McDonald", "De la Cruz Ana",
  ]);
  expect([sentence("DOLOR EN  LA RODILLA"), sentence("Lesión de Ana")]).toEqual(["Dolor en la rodilla", "Lesión de Ana"]);
  expect(plain("  Núñez   ÁNGEL ")).toBe("nunez angel");
});

it("notices the same person written down twice, not every two people alike", () => {
  const alike = (a: string, b: string) => almostSame(plain(a), plain(b));
  expect([alike("Laura Santos", "Laura Santo"), alike("Yokasta Reyes", "Yocasta Reyes"), alike("Franklin Abreu", "Franklyn Abreu")]).toEqual([true, true, true]);
  expect([alike("Ana Pérez", "Eva Pérez"), alike("Luis Gil", "Luis Paz"), alike("Ana Pérez", "Ana Pérez"), alike("Ana", "Ena"), alike("Ana Gil Paz", "Ana Gil")]).toEqual([false, false, false, false, false]);
});
