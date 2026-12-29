/**
 * Fills the local database with made-up clients, to look around the admin
 * before there are real ones: npm run demo
 *
 * Stop "npm run dev" first. It only touches the .data folder of this computer,
 * and only when that database is still empty.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { hashPassword } from "../src/server/auth/hash.mjs";
import { openLocalDatabase } from "./database.mjs";

const NAMES = `Ana Pérez|Luis Gil|Rosa Núñez|Carlos Matos|Yokasta Reyes|José Ángel Peña|Laura Santos|Miguel Rosario|Paola Jiménez|Rafael Cruz|Carolina Mejía|Wilson Tavárez|Génesis Polanco|Héctor Báez|Natalia Vargas|Edwin Castillo|Marlenis Ortiz|Franklin Abreu|Daniela Guzmán|Ramón Familia|Yudelka Marte|Joel Encarnación|Patricia Lora|Starlin Féliz|Mariel Disla|Omar Contreras|Karina Almonte|Pedro Luis Sosa|Leidy Moreta|Víctor Hidalgo|Stephanie Rojas|Junior Valdez|Claudia Espinal|Ángel Montero|Dahiana Paulino|Kelvin Suero|Rosanna Beltré|Alexis Ventura|Nicole Tejada|Manuel de Jesús|Fiordaliza Cabral|Brayan Lantigua|Isabel Quezada|Randy Olivo|Gabriela Pimentel|Tomás Arias|Yamilet Frías|Darwin Corporán|Melissa Acosta|Freddy Liriano`.split("|");

/** Made-up prices: the real ones are entered in Planes. */
const PLANS = [
  { name: "Mensual", price: 150_000, unit: "month", count: 1 },
  { name: "Trimestral", price: 400_000, unit: "month", count: 3 },
  { name: "Quincenal", price: 90_000, unit: "day", count: 15 },
  { name: "Pase de un día", price: 20_000, unit: "day", count: 1 },
];

/** The same people every time, so two runs look alike. */
let seed = 20261229;
const random = () => ((seed = (seed * 48_271) % 2_147_483_647) - 1) / 2_147_483_646;
const pick = (list) => list[Math.floor(random() * list.length)];

const DAY = 86_400_000;
const at = (day) => Date.parse(`${day}T00:00:00Z`);
const add = (day, n) => new Date(at(day) + n * DAY).toISOString().slice(0, 10);
const addMonths = (day, n) => {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};
const end = (start, plan) => (plan.unit === "month" ? addMonths(start, plan.count) : add(start, plan.count - 1));

/** @param {import("./database.mjs").Query} query */
export async function fillWithDemo(query) {
  if ((await query("select 1 from members limit 1")).rows.length) throw new Error("Ya hay clientes guardados. No se tocó nada.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
  const password = randomBytes(9).toString("base64url");
  const hash = await hashPassword(password);

  await query("begin");
  const owner = (await query("insert into staff (name, username, password_hash, role) values ('Dueño de prueba', 'demo', $1, 'owner') on conflict (username) do update set password_hash = excluded.password_hash returning id", [hash])).rows[0].id;
  const desk = (await query("insert into staff (name, username, password_hash, role, active) values ('Recepción de prueba', 'demo.recepcion', $1, 'desk', false) on conflict (username) do update set name = excluded.name returning id", [hash])).rows[0].id;
  for (const plan of PLANS)
    plan.id = (await query("insert into plans (name, price_cents, unit, count) values ($1, $2, $3, $4) on conflict do nothing returning id", [plan.name, plan.price, plan.unit, plan.count])).rows[0]?.id;

  const visits = { member: [], day: [], at: [], state: [] };
  for (const [i, name] of NAMES.entries()) {
    const joined = add(today, -Math.floor(random() * 170) - 3);
    const phone = i % 13 === 12 ? null : `180955501${String(i).padStart(2, "0")}`;
    const birthday = i === 6 ? `1994${today.slice(4)}` : random() < 0.6 ? `${1970 + Math.floor(random() * 36)}-0${1 + Math.floor(random() * 9)}-1${Math.floor(random() * 9)}` : null;
    const member = (
      await query("insert into members (name, phone, whatsapp_ok_at, birthday, created_at, created_by) values ($1, $2, case when $3::boolean then now() end, $4, $5, $6) returning id", [
        name, phone, phone !== null && random() < 0.86, birthday, `${joined}T15:00:00Z`, desk,
      ])
    ).rows[0].id;
    if (i % 17 === 16) continue; // Registered, but never bought.

    const plan = random() < 0.72 ? PLANS[0] : pick(PLANS.slice(1, 3));
    const quits = random() < 0.2;
    let start = joined;
    while (start <= today) {
      const until = end(start, plan);
      const partial = random() < 0.05;
      const membership = (
        await query(
          "insert into memberships (request_id, member_id, plan_id, plan_name, price_cents, starts_on, ends_on, anchor_day, created_at, created_by, unit) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id",
          [randomUUID(), member, plan.id, plan.name, plan.price, start, until, Number(start.slice(8)), `${start}T14:00:00Z`, desk, plan.unit],
        )
      ).rows[0].id;
      await query("insert into payments (request_id, member_id, membership_id, amount_cents, method, day, paid_at, received_by) values ($1, $2, $3, $4, $5, $6, $7, $8)", [
        randomUUID(), member, membership, partial && until >= today ? plan.price / 2 : plan.price, pick(["cash", "cash", "transfer", "card"]), start, `${start}T1${Math.floor(random() * 8)}:${10 + Math.floor(random() * 49)}:00Z`, random() < 0.7 ? desk : owner,
      ]);
      if (quits && random() < 0.4) break;
      start = plan.unit === "day" ? add(until, 1) : until;
      if (random() < 0.15) start = add(start, Math.floor(random() * 6));
    }

    const eager = 0.25 + random() * 0.5;
    const last = (await query("select max(ends_on)::text as day from memberships where member_id = $1", [member])).rows[0].day;
    for (let day = joined > add(today, -112) ? joined : add(today, -112); day <= today && day <= last; day = add(day, 1)) {
      const sunday = new Date(at(day)).getUTCDay() === 0;
      if (sunday || random() > eager) continue;
      const hour = pick([9, 10, 10, 11, 12, 13, 19, 20, 21, 22, 22, 23]);
      const moment = `${day}T${String(hour).padStart(2, "0")}:${10 + Math.floor(random() * 49)}:00Z`;
      if (Date.parse(moment) > Date.now()) continue;
      visits.member.push(member);
      visits.day.push(day);
      visits.at.push(moment);
      visits.state.push("active");
    }
  }
  await query("insert into check_ins (member_id, day, at, by_staff, state) select m, d, a, $5, s from unnest($1::int[], $2::date[], $3::timestamptz[], $4::text[]) as v(m, d, a, s) order by a", [
    visits.member, visits.day, visits.at, visits.state, desk,
  ]);
  await query("commit");
  return { username: "demo", password };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = await openLocalDatabase();
  try {
    const { username, password } = await fillWithDemo(db.query);
    console.log(`\nListo: ${NAMES.length} clientes inventados.\n\n  npm run dev\n  http://localhost:3000/admin\n\n  Usuario:    ${username}\n  Contraseña: ${password}\n\nPara borrarlo todo, elimina la carpeta .data.\n`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
