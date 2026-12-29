import { Rule } from "../gym/rule";

export { hashPassword, verifyPassword } from "./hash.mjs";

export const MIN_PASSWORD = 10;

/** Long beats complicated: a phrase is easy to remember and hard to guess. */
export function checkPassword(password: string, username: string, field = "password") {
  if (password.length < MIN_PASSWORD) throw new Rule(`La contraseña necesita ${MIN_PASSWORD} caracteres o más.`, field);
  if (password.length > 200) throw new Rule("La contraseña es demasiado larga.", field);
  const plain = password.toLowerCase();
  if (new Set(plain).size < 5 || "01234567890123456789".includes(plain) || plain.includes(username) || /^(dipe|contrase[nñ]a|password)/.test(plain))
    throw new Rule("Esa contraseña es fácil de adivinar. Prueba con tres o cuatro palabras que no vayan juntas.", field);
}
