// @ts-check
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/** Slow and memory-hungry on purpose: about a tenth of a second and 32 MB per guess. */
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LENGTH = 32;

/**
 * @param {string} password
 * @param {Buffer} salt
 * @returns {Promise<Buffer>}
 */
const derive = (password, salt) =>
  new Promise((resolve, reject) => scrypt(password.normalize("NFKC"), salt, LENGTH, COST, (error, key) => (error ? reject(error) : resolve(key))));

/**
 * What is kept instead of the password. Nobody can read the password back from it.
 *
 * @param {string} password
 */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt.${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}

/** What unknown usernames are checked against, so they take as long to refuse as real ones. */
const NOBODY = `scrypt.${Buffer.alloc(16).toString("base64url")}.${Buffer.alloc(LENGTH).toString("base64url")}`;

/**
 * @param {string} password
 * @param {string | undefined} stored
 */
export async function verifyPassword(password, stored) {
  const [scheme, salt, key] = (stored ?? NOBODY).split(".");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"));
  return expected.length === actual.length && timingSafeEqual(expected, actual) && stored !== undefined;
}
