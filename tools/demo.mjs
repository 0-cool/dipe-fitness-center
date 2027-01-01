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

/** What the counter sells: drinks at one price, and clothes at whatever each piece costs. */
const DRINKS = { Agua: 2_500, Gatorade: 7_500, Monster: 15_000, "Red Bull": 14_000, "Jugo natural": 10_000 };
const CLOTHES = ["Licra deportiva", "Licra deportiva roja", "Top deportivo", "Camiseta DIPE", "Guantes"];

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
const isSunday = (day) => new Date(at(day)).getUTCDay() === 0;
/** Mornings, or the end of the afternoon, in the clock of the server. */
const moment = (day, shift) => `${day}T${String(pick(shift === "am" ? [10, 10, 11, 12, 13] : [20, 21, 22, 22, 23])).padStart(2, "0")}:${10 + Math.floor(random() * 49)}:00Z`;

/** Days of visits to make up. */
const BACK = 112;

/** @param {import("./database.mjs").Query} query */
export async function fillWithDemo(query) {
  if ((await query("select 1 from members limit 1")).rows.length) throw new Error("Ya hay clientes guardados. No se tocó nada.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
  const password = randomBytes(9).toString("base64url");
  const hash = await hashPassword(password);

  await query("begin");
  const hire = async (name, username, role, active) =>
    (
      await query(
        "insert into staff (name, username, password_hash, role, active) values ($1, $2, $3, $4, $5) on conflict (username) do update set password_hash = excluded.password_hash returning id",
        [name, username, hash, role, active],
      )
    ).rows[0].id;
  const owner = await hire("Dueño de prueba", "demo", "owner", true);
  const desk = await hire("Recepción de prueba", "demo.recepcion", "desk", false);

  /** The gym's real plans and prices, which come with the database. */
  const plans = (await query("select id, name, price_cents as price, unit, count, joining from plans where active order by id")).rows;
  const joining = plans.find((plan) => plan.joining);
  const monthly = plans.find((plan) => plan.unit === "month" && !plan.joining);
  const daily = plans.find((plan) => plan.unit === "day" && plan.count === 1);

  const sales = [];
  const payments = [];
  const visits = [];
  const items = [];
  const counter = [];
  const sell = (member, plan, start, end, when) => {
    const request = randomUUID();
    sales.push([request, member, plan.id, plan.name, plan.price, plan.unit, start, end, Number(start.slice(8)), when, desk]);
    return request;
  };
  const receive = (member, request, cents, method, day, when) =>
    payments.push([request ?? randomUUID(), member, cents, method, day, when, random() < 0.7 ? desk : owner]);

  for (const [i, name] of NAMES.entries()) {
    const joined = add(today, -Math.floor(random() * 170) - 3);
    const shift = random() < 0.4 ? "am" : "pm";
    // Most people come by the day, and some have not left a phone yet, as in the real gym.
    const kind = i % 17 === 16 ? null : random() < 0.45 ? "month" : "day";
    const phone = random() < 0.3 ? null : `180955501${String(i).padStart(2, "0")}`;
    const birthday = i === 6 ? `1994${today.slice(4)}` : random() < 0.5 ? `${1970 + Math.floor(random() * 36)}-0${1 + Math.floor(random() * 9)}-1${Math.floor(random() * 9)}` : null;
    const member = (
      await query(
        `insert into members (name, phone, whatsapp_ok_at, shift, by_day, birthday, notes, created_at, created_by)
         values ($1, $2, case when $3::boolean then now() end, $4, $5, $6, $7, $8, $9) returning id`,
        [name, phone, phone !== null && random() < 0.86, shift, kind === "day", birthday, i % 11 === 3 ? "Lesión en la rodilla derecha" : null, `${joined}T15:00:00Z`, desk],
      )
    ).rows[0].id;
    if (!kind) continue; // Registered, but never bought.

    let last = today;
    if (kind === "month") {
      const quits = random() < 0.2;
      let start = joined;
      let plan = joining ?? monthly;
      while (start <= today) {
        last = addMonths(start, 1);
        const when = `${start}T14:00:00Z`;
        const request = sell(member, plan, start, last, when);
        const short = random() < 0.08 && last >= today;
        receive(member, request, short ? plan.price - 45_000 : plan.price, pick(["cash", "cash", "transfer", "card"]), start, when);
        if (quits && random() < 0.4) break;
        start = random() < 0.15 ? add(last, Math.floor(random() * 6)) : last;
        plan = monthly;
      }
    }

    const eager = 0.2 + random() * 0.5;
    /** Whoever leaves money in advance does it always. */
    const ahead = kind === "day" && random() < 0.4;
    let fund = 0;
    for (let day = joined > add(today, -BACK) ? joined : add(today, -BACK); day <= today && day <= last; day = add(day, 1)) {
      if (isSunday(day) || random() > eager) continue;
      const when = moment(day, shift);
      if (Date.parse(when) > Date.now()) continue;
      visits.push([member, day, when, desk, kind === "day" ? "paid" : "active"]);
      if (kind === "month") continue;
      if (ahead && fund < daily.price) {
        receive(member, null, 50_000, "cash", day, when);
        fund += 50_000;
      }
      const request = sell(member, daily, day, day, when);
      if (ahead) fund -= daily.price;
      else if (day < add(today, -9) || random() < 0.93) receive(member, request, daily.price, "cash", day, when);
      if (ahead && random() < 0.3 && fund >= 2_500) {
        const request = randomUUID();
        items.push([request, member, "Agua", -2_500, day, when, desk]);
        counter.push([request, "Agua", 1, 2_500, null, member, day, when, desk]);
        fund -= 2_500;
      }
    }
  }

  for (let day = add(today, -BACK); day <= today; day = add(day, 1)) {
    if (isSunday(day)) continue;
    for (let i = 2 + Math.floor(random() * 9); i > 0; i--) {
      const when = moment(day, random() < 0.4 ? "am" : "pm");
      const clothes = random() < 0.07;
      const name = clothes ? pick(CLOTHES) : pick(["Agua", "Agua", "Agua", ...Object.keys(DRINKS)]);
      const price = clothes ? 30_000 + 500 * Math.floor(random() * 90) : DRINKS[name];
      const quantity = !clothes && random() < 0.15 ? 2 : 1;
      if (Date.parse(when) <= Date.now()) counter.push([randomUUID(), name, quantity, price, pick(["cash", "cash", "cash", "transfer", "card"]), null, day, when, random() < 0.7 ? desk : owner]);
    }
  }

  /** Sends many rows in one trip. */
  const save = async (sql, types, rows) => {
    if (rows.length) await query(sql.replace("$rows", `unnest(${types.map((type, i) => `$${i + 1}::${type}[]`).join(", ")})`), types.map((_, i) => rows.map((row) => row[i])));
  };
  await save(
    `insert into memberships (request_id, member_id, plan_id, plan_name, price_cents, unit, starts_on, ends_on, anchor_day, created_at, created_by)
     select * from $rows as r (a, b, c, d, e, f, g, h, i, j, k) order by j`,
    ["uuid", "int", "int", "text", "int", "text", "date", "date", "int", "timestamptz", "int"], sales,
  );
  await save(
    `insert into payments (request_id, member_id, membership_id, amount_cents, method, day, paid_at, received_by)
     select r.request, r.member, s.id, r.cents, r.method, r.day, r.at, r.staff
     from $rows as r (request, member, cents, method, day, at, staff) left join memberships s on s.request_id = r.request order by r.at`,
    ["uuid", "int", "int", "text", "date", "timestamptz", "int"], payments,
  );
  await save("insert into adjustments (request_id, member_id, concept, amount_cents, day, at, by_staff) select * from $rows as r (a, b, c, d, e, f, g) order by f", ["uuid", "int", "text", "int", "date", "timestamptz", "int"], items);
  await save("insert into products (name, price_cents) select * from $rows as r (a, b)", ["text", "int"], Object.entries(DRINKS));
  await save(
    `with rows as (select * from $rows as r (request, name, quantity, price, method, member, day, at, staff)),
      sold as (
        insert into sales (request_id, concept, total_cents, method, member_id, day, sold_at, sold_by)
        select request, name || case when quantity > 1 then ' x' || quantity else '' end, quantity * price, method, member, day, at, staff from rows order by at
        returning id, request_id)
     insert into sale_items (sale_id, product_id, name, quantity, price_cents)
     select s.id, p.id, r.name, r.quantity, r.price from rows r join sold s on s.request_id = r.request left join products p on p.name = r.name order by s.id`,
    ["uuid", "text", "int", "int", "text", "int", "date", "timestamptz", "int"], counter,
  );
  await save("insert into check_ins (member_id, day, at, by_staff, state) select * from $rows as r (a, b, c, d, e) order by c", ["int", "date", "timestamptz", "int", "text"], visits);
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
