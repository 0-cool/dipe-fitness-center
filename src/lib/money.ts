/** Money is whole centavos everywhere, so sums are always exact. */
export const pesos = (cents: number) => {
  const [whole, decimals] = (Math.abs(cents) / 100).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  return `${cents < 0 ? "-" : ""}RD$${grouped}${decimals === "00" ? "" : `.${decimals}`}`;
};

/** Reads "1,500", "1500.50" or "RD$ 1,500". Returns null when it is not an amount. */
export function toCents(text: string): number | null {
  const clean = text.replace(/rd\$|\$|\s/gi, "");
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean.replace(/,/g, "")) * 100);
  return cents <= 100_000_000 ? cents : null;
}

/** For amount fields: "1500" or "1500.50". */
export const toField = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
