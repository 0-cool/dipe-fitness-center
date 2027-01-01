/** Accents, capitals and stray spaces never tell two people apart. */
export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** "martes" → "Martes" */
export const capital = (text: string) => text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());

const SMALL = new Set(["de", "del", "la", "las", "los", "y", "e", "da", "dos"]);

/** "ANA DE LA CRUZ" → "Ana de la Cruz". Names already written with small letters are left alone. */
export function properName(text: string): string {
  const name = tidy(text);
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .split(" ")
    .map((word, i) => (i > 0 && SMALL.has(word) ? word : word.replace(/\p{L}/u, (letter) => letter.toUpperCase())))
    .join(" ")
    .replace(/(?<=[-'.(])\p{L}/gu, (letter) => letter.toUpperCase());
}

/** "DOLOR EN LA RODILLA" → "Dolor en la rodilla" */
export function sentence(text: string): string {
  const line = tidy(text);
  return line !== line.toUpperCase() ? line : line.charAt(0) + line.slice(1).toLowerCase();
}

/** How many letters have to change to turn one word into the other. */
function edits(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = row;
  }
  return previous[b.length];
}

/** Whether two names differ in a letter or two, as when the same person was written down twice. */
export function almostSame(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 2) return false;
  const [one, two] = [a.split(" "), b.split(" ")];
  if (one.length < 2 || one.length !== two.length) return false;
  let total = 0;
  for (const [i, word] of one.entries()) {
    const other = two[i];
    if (word === other) continue;
    if (word[0] !== other[0]) return false;
    const n = edits(word, other);
    total += n;
    if (total > 2 || n > (Math.max(word.length, other.length) >= 6 ? 2 : 1)) return false;
  }
  return true;
}
