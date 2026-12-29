import { expect, it } from "vitest";
import { toCsv } from "@/lib/csv";

it("opens in Excel with its accents, and never runs what a client's name says", () => {
  const csv = toCsv([
    ["Número", "Nombre", "Debe"],
    [1001, 'Ana "La Fuerte", Pérez', 1500.5],
    [1002, '=HYPERLINK("http://malo.com")', null],
    [1003, "+1 809 555 0101", -5],
  ]);
  expect(csv).toBe('\uFEFFNúmero,Nombre,Debe\r\n1001,"Ana ""La Fuerte"", Pérez",1500.5\r\n1002,"\'=HYPERLINK(""http://malo.com"")",\r\n1003,\'+1 809 555 0101,-5\r\n');
});
