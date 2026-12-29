import { beforeEach, describe, expect, it } from "vitest";
import { addStaff, changePassword, createFirstOwner, listStaff, resetPassword, setStaffActive, signIn, signOut, staffFor } from "@/server/auth/accounts";
import { checkPassword, hashPassword, verifyPassword } from "@/server/auth/passwords";
import type { Database } from "@/server/db";
import { emptyDatabase } from "./support/gym";

const PASSWORD = "mancuerna azul cielo";
const ip = "190.0.0.1";
const setup = { code: "", expected: null, ip };

let db: Database;
beforeEach(async () => void (db = await emptyDatabase()));

const firstOwner = async () => {
  const key = await createFirstOwner(db, { name: "Dueño", username: "dueno", password: PASSWORD }, setup);
  return { key, owner: (await staffFor(db, key))! };
};

describe("passwords", () => {
  it("are kept so that nobody can read them back", async () => {
    const [one, two] = [await hashPassword(PASSWORD), await hashPassword(PASSWORD)];
    expect(one).not.toBe(two);
    expect(one).not.toContain(PASSWORD);
    expect([await verifyPassword(PASSWORD, one), await verifyPassword(`${PASSWORD} `, one), await verifyPassword("", undefined)]).toEqual([true, false, false]);
  });

  it("must not be easy to guess", () => {
    for (const weak of ["corta", "1234567890", "aaaaaaaaaaaa", "maria.perez1", "dipefitness2026", "contraseña1"]) expect(() => checkPassword(weak, "maria.perez")).toThrow();
    expect(() => checkPassword(PASSWORD, "maria.perez")).not.toThrow();
  });
});

describe("the first account", () => {
  it("needs the code, and can only be made once", async () => {
    const account = { name: "Dueño", username: " Dueno ", password: PASSWORD };
    await expect(createFirstOwner(db, account, { code: "adivino", expected: "el-de-verdad", ip })).rejects.toThrow("no es el código");
    // A site where nobody has set the code yet must stay shut, even to an empty one.
    await expect(createFirstOwner(db, account, { code: "", expected: "", ip })).rejects.toThrow("Falta definir");
    const both = await Promise.allSettled([1, 2].map(() => createFirstOwner(db, account, { code: "el-de-verdad", expected: "el-de-verdad", ip })));
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await listStaff(db.sql)).toMatchObject([{ username: "dueno", role: "owner" }]);
  });
});

describe("signing in", () => {
  it("opens a session that signing out ends", async () => {
    const { owner } = await firstOwner();
    const key = await signIn(db, { username: "DUENO", password: PASSWORD, ip });
    expect(await staffFor(db, key)).toEqual(owner);
    await signOut(db, key);
    expect(await staffFor(db, key)).toBeNull();
    expect(await staffFor(db, "inventada")).toBeNull();
  });

  it("keeps no usable key in the database", async () => {
    const { key } = await firstOwner();
    expect(JSON.stringify(await db.sql`select * from sessions`)).not.toContain(key);
  });

  it("says the same whether the name or the password is wrong", async () => {
    await firstOwner();
    const why = (username: string, password: string) => signIn(db, { username, password, ip: "1.1.1.1" }).catch((error) => error.message);
    expect(await why("dueno", "otra cosa distinta")).toBe(await why("nadie", PASSWORD));
  });

  it("stops after five wrong guesses, even all at once, without locking others out", async () => {
    const { owner } = await firstOwner();
    await addStaff(db, owner, { name: "Rosa", username: "rosa", password: "barra larga y banco", role: "desk" });
    const guesses = await Promise.allSettled(Array.from({ length: 9 }, (_, i) => signIn(db, { username: "dueno", password: `intento número ${i}`, ip })));
    const reasons = guesses.map((g) => (g as PromiseRejectedResult).reason.message);
    expect(reasons.filter((r) => r.startsWith("Demasiados"))).toHaveLength(4);
    await expect(signIn(db, { username: "dueno", password: PASSWORD, ip })).rejects.toThrow("Demasiados intentos");
    await expect(signIn(db, { username: "dueno", password: PASSWORD, ip: "190.0.0.2" })).resolves.toBeTruthy();
    await expect(signIn(db, { username: "rosa", password: "barra larga y banco", ip })).resolves.toBeTruthy();
    await db.sql`update login_attempts set at = at - interval '16 minutes'`;
    await expect(signIn(db, { username: "dueno", password: PASSWORD, ip })).resolves.toBeTruthy();
  });

  it("ends by itself, and lasts while it is used", async () => {
    const { key } = await firstOwner();
    await db.sql`update sessions set expires_at = now() + interval '3 days'`;
    expect(await staffFor(db, key)).not.toBeNull();
    const [{ days }] = await db.sql<{ days: number }>`select round(extract(epoch from expires_at - now()) / 86400)::int as days from sessions`;
    expect(days).toBe(14);
    await db.sql`update sessions set created_at = now() - interval '59 days', expires_at = now() + interval '1 day'`;
    await staffFor(db, key);
    const [{ hours }] = await db.sql<{ hours: number }>`select round(extract(epoch from expires_at - now()) / 3600)::int as hours from sessions`;
    expect(hours).toBe(24);
    await db.sql`update sessions set expires_at = now() - interval '1 second'`;
    expect(await staffFor(db, key)).toBeNull();
  });
});

describe("the team", () => {
  it("is run by the owner alone", async () => {
    const { owner } = await firstOwner();
    const rosa = { name: "Rosa", username: "rosa", password: "barra larga y banco", role: "desk" as const };
    await addStaff(db, owner, rosa);
    await expect(addStaff(db, owner, { ...rosa, username: "ROSA" })).rejects.toThrow("ya existe");
    const key = await signIn(db, { ...rosa, ip });
    const desk = (await staffFor(db, key))!;
    await expect(addStaff(db, desk, { ...rosa, username: "otra", role: "owner" })).rejects.toThrow("Solo el dueño");
    await expect(resetPassword(db, desk, owner.id, "una clave nueva mía")).rejects.toThrow("Solo el dueño");
    await expect(setStaffActive(db, desk, owner.id, false)).rejects.toThrow("Solo el dueño");
    await expect(setStaffActive(db, owner, owner.id, false)).rejects.toThrow("a ti mismo");
  });

  it("loses access at once when the owner takes it away or changes the password", async () => {
    const { owner } = await firstOwner();
    const rosa = { name: "Rosa", username: "rosa", password: "barra larga y banco", role: "desk" as const };
    await addStaff(db, owner, rosa);
    const key = await signIn(db, { ...rosa, ip });
    const { id } = (await staffFor(db, key))!;
    await resetPassword(db, owner, id, "otra frase bien distinta");
    expect(await staffFor(db, key)).toBeNull();
    await expect(signIn(db, { ...rosa, ip })).rejects.toThrow("no son correctos");
    const again = await signIn(db, { ...rosa, password: "otra frase bien distinta", ip });
    await setStaffActive(db, owner, id, false);
    expect(await staffFor(db, again)).toBeNull();
    await expect(signIn(db, { ...rosa, password: "otra frase bien distinta", ip })).rejects.toThrow("no son correctos");
  });

  it("changes a password only with the current one, and signs out the other browsers", async () => {
    const { owner, key } = await firstOwner();
    const phone = await signIn(db, { username: "dueno", password: PASSWORD, ip });
    await expect(changePassword(db, owner, { current: "no es esta", next: "frase nueva y larga", key, ip })).rejects.toThrow("contraseña actual");
    await changePassword(db, owner, { current: PASSWORD, next: "frase nueva y larga", key, ip });
    expect(await staffFor(db, key)).not.toBeNull();
    expect(await staffFor(db, phone)).toBeNull();
  });
});
