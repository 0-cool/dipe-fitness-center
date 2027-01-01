import type { Day } from "@/lib/dates";
import { pesos } from "@/lib/money";
import { capital, sentence } from "@/lib/names";
import type { Database, Sql } from "../db";
import { balanceOf, holdMember, reasonFrom, undo } from "./account";
import { record } from "./log";
import type { Method } from "./payments";
import { listProducts } from "./products";
import { Rule, SLIP, ownerOnly, type Staff } from "./rule";

/**
 * One kind of thing in a sale: a product, or something written down on the spot.
 * The price of a product is the one on the screen, to notice when it has changed.
 */
export type Line = { quantity: number; priceCents: number } & ({ productId: number } | { name: string });

export type Ticket = {
  /** Made with the ticket, so sending it twice sells once. */
  requestId: string;
  lines: Line[];
  /** How it was paid, or the client whose account it goes to. */
  to: Method | { memberId: number };
};

/** The most of one thing, of different things and of money in a single sale. Past these, a finger slipped. */
const PIECES = 99;
const LINES = 20;
const MOST = 100_000_000;

type Item = { productId: number | null; name: string; quantity: number; priceCents: number };

/** What is being sold, by the prices of today and with tidy names. */
async function itemsFrom(sql: Sql, lines: Line[]): Promise<Item[]> {
  if (!lines.length) throw new Rule("Elige qué se vendió.");
  if (lines.length > LINES) throw new Rule(`Son demasiados artículos distintos. Registra hasta ${LINES} cada vez.`);
  const products = new Map((await listProducts(sql, { active: true })).map((product) => [product.id, product]));
  return lines.map((line) => {
    const { quantity, priceCents } = line;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > PIECES) throw new Rule(`Revisa las cantidades: van de 1 a ${PIECES}.`);
    if ("name" in line) {
      const name = capital(sentence(line.name));
      if (name.length < 2) throw new Rule("Escribe qué se vendió.");
      if (!Number.isInteger(priceCents) || priceCents < 1) throw new Rule(`Revisa el precio de ${name}.`);
      return { productId: null, name, quantity, priceCents };
    }
    const product = products.get(line.productId);
    if (!product) throw new Rule("Un producto ya no está a la venta. Revisa el total y cobra otra vez.");
    if (product.priceCents !== priceCents) throw new Rule(`${product.name} ahora cuesta ${pesos(product.priceCents)}. Revisa el total y cobra otra vez.`);
    return { productId: product.id, name: product.name, quantity, priceCents };
  });
}

/** "Agua x2, Monster" */
const inWords = (items: Item[]) => items.map(({ name, quantity }) => (quantity > 1 ? `${name} x${quantity}` : name)).join(", ");

export type Sold = {
  id: number;
  concept: string;
  totalCents: number;
  method: Method | null;
  /** The client who has it on their account, and what is left in it. */
  member: { name: string; balance: number } | null;
};

/** Sells everything on the ticket, or nothing. No stock is kept, so nothing ever runs out. */
export async function sellItems(db: Database, staff: Staff, { requestId, lines, to }: Ticket, today: Day): Promise<Sold> {
  const [method, memberId] = typeof to === "string" ? [to, null] : [null, to.memberId];
  return db.transaction(async (sql) => {
    if (memberId !== null) await holdMember(sql, memberId);
    // The answer is always what was written down, even if the same ticket comes back asking for something else.
    const saved = async () =>
      (
        await sql<Omit<Sold, "member"> & { memberId: number | null; name: string }>`
          select s.id, s.concept, s.total_cents as "totalCents", s.method, s.member_id as "memberId", m.name
          from sales s left join members m on m.id = s.member_id where s.request_id = ${requestId}`
      )[0];
    let sold = await saved();
    if (!sold) {
      await write(sql, staff, { requestId, method, memberId, items: await itemsFrom(sql, lines) }, today);
      sold = await saved();
    }
    const { memberId: owes, name, ...sale } = sold;
    return { ...sale, member: owes === null ? null : { name, balance: await balanceOf(sql, owes) } };
  });
}

type Entry = { requestId: string; method: Method | null; memberId: number | null; items: Item[] };

/** Writes a sale down, unless the same one arrived twice and the other got here first. */
async function write(sql: Sql, staff: Staff, { requestId, method, memberId, items }: Entry, today: Day): Promise<void> {
  const concept = inWords(items);
  const total = items.reduce((sum, item) => sum + item.quantity * item.priceCents, 0);
  if (total > MOST) throw new Rule(`Son ${pesos(total)}. Revisa las cantidades y los precios.`);
  const [sale] = await sql<{ id: number }>`
    insert into sales (request_id, concept, total_cents, method, member_id, day, sold_by)
    values (${requestId}, ${concept}, ${total}, ${method}, ${memberId}, ${today}, ${staff.id})
    on conflict (request_id) do nothing returning id`;
  if (!sale) return;
  await sql`
    insert into sale_items (sale_id, product_id, name, quantity, price_cents)
    select ${sale.id}::int, product, name, quantity, price
    from unnest(${items.map((i) => i.productId)}::int[], ${items.map((i) => i.name)}::text[], ${items.map((i) => i.quantity)}::int[], ${items.map((i) => i.priceCents)}::int[])
      with ordinality as r (product, name, quantity, price, n) order by n`;
  if (memberId !== null)
    await sql`
      insert into adjustments (request_id, member_id, concept, amount_cents, day, by_staff)
      values (${requestId}, ${memberId}, ${concept}, ${-total}, ${today}, ${staff.id})`;
}

type Found = { id: number; request_id: string; concept: string; total_cents: number; on_account: boolean };

async function voidWith(sql: Sql, staff: Staff, { id, request_id, concept, total_cents, on_account }: Found, reason: string): Promise<void> {
  if (on_account) {
    // The client gets the money back in their account, and the sale goes with it.
    const [adjustment] = await sql<{ id: number }>`select id from adjustments where request_id = ${request_id}`;
    return undo(sql, staff, { kind: "adjustment", id: adjustment.id }, false, reason);
  }
  await sql`update sales set voided_at = now(), voided_by = ${staff.id}, void_reason = ${reason} where id = ${id}`;
  await record(sql, staff, "Venta anulada", `${concept}, ${pesos(total_cents)}. ${reason}`);
}

/** Takes back a sale made a moment ago by the same person. */
export async function undoSale(db: Database, staff: Staff, id: number): Promise<void> {
  await db.transaction(async (sql) => {
    const [sale] = await sql<Found>`
      select id, request_id, concept, total_cents, member_id is not null as on_account from sales
      where id = ${id} and voided_at is null and sold_by = ${staff.id} and sold_at > now() - make_interval(mins => ${SLIP}) for update`;
    if (!sale) throw new Rule("Ya no se puede deshacer desde aquí. El dueño puede anularla en Ventas.");
    await voidWith(sql, staff, sale, "Deshecho al momento");
  });
}

/** Voids any sale, whenever it was, with a reason. */
export async function voidSale(db: Database, staff: Staff, id: number, why: string): Promise<void> {
  ownerOnly(staff);
  const reason = reasonFrom(why);
  await db.transaction(async (sql) => {
    const [sale] = await sql<Found>`
      select id, request_id, concept, total_cents, member_id is not null as on_account from sales where id = ${id} and voided_at is null for update`;
    if (!sale) throw new Rule("Esa venta ya estaba anulada.");
    await voidWith(sql, staff, sale, reason);
  });
}

export type Sale = {
  id: number;
  concept: string;
  totalCents: number;
  method: Method | null;
  memberId: number | null;
  member: string | null;
  day: Day;
  soldAt: Date;
  soldBy: string;
  /** Sold by whoever is looking, so recently that they may still take it back. */
  fresh: boolean;
  voided: { by: string; reason: string } | null;
};

/** What was sold on some days, latest first, paid or on account. */
export async function salesBetween(sql: Sql, staff: Staff, from: Day, to: Day): Promise<Sale[]> {
  const rows = await sql<Omit<Sale, "voided"> & { voidedBy: string | null; reason: string | null }>`
    select s.id, s.concept, s.total_cents as "totalCents", s.method, s.member_id as "memberId", m.name as member, s.day, s.sold_at as "soldAt", r.name as "soldBy",
      s.voided_at is null and s.sold_by = ${staff.id} and s.sold_at > now() - make_interval(mins => ${SLIP}) as fresh, v.name as "voidedBy", s.void_reason as reason
    from sales s join staff r on r.id = s.sold_by left join members m on m.id = s.member_id left join staff v on v.id = s.voided_by
    where s.day between ${from}::date and ${to}::date order by s.id desc`;
  return rows.map(({ voidedBy, reason, ...sale }) => ({ ...sale, voided: reason === null ? null : { by: voidedBy ?? "", reason } }));
}

export type SoldItem = {
  day: Day; soldAt: Date; name: string; quantity: number; priceCents: number; method: Method | null; member: string | null; soldBy: string; voidReason: string | null;
};

/** Every single thing sold on some days, in order, for a spreadsheet. */
export const itemsBetween = (sql: Sql, from: Day, to: Day) =>
  sql<SoldItem>`
    select s.day, s.sold_at as "soldAt", i.name, i.quantity, i.price_cents as "priceCents", s.method, m.name as member, r.name as "soldBy", s.void_reason as "voidReason"
    from sale_items i join sales s on s.id = i.sale_id join staff r on r.id = s.sold_by left join members m on m.id = s.member_id
    where s.day between ${from}::date and ${to}::date order by i.id`;

export type Article = { name: string; /** Has a fixed price, and is sold with one touch. */ product: boolean; units: number; cents: number };

/**
 * How much of each thing was sold on some days, biggest amount first. A product
 * counts as one whatever it was called or cost at the time, and what was written
 * down counts with whatever has the same name, accents and capitals aside.
 */
export const articlesBetween = (sql: Sql, from: Day, to: Day) =>
  sql<Article>`
    select coalesce(max(p.name), (array_agg(i.name order by i.id desc))[1]) as name, count(p.id) > 0 as product,
      sum(i.quantity) as units, sum(i.quantity * i.price_cents) as cents
    from sale_items i join sales s on s.id = i.sale_id left join products p on p.id = i.product_id
    where s.day between ${from}::date and ${to}::date and s.voided_at is null
    group by translate(lower(coalesce(p.name, i.name)), 'áéíóúü', 'aeiouu')
    order by cents desc, units desc, name`;

/** What has been written down before, latest first, so the desk types each name once. Whatever is a product by now has its own button. */
export async function writtenBefore(sql: Sql): Promise<string[]> {
  const rows = await sql<{ name: string }>`
    select name from (
      select distinct on (lower(i.name)) i.name, i.id from sale_items i join sales s on s.id = i.sale_id
      where i.product_id is null and s.voided_at is null order by lower(i.name), i.id desc
    ) latest where not exists (select 1 from products where active and lower(products.name) = lower(latest.name))
    order by id desc limit 60`;
  return rows.map((row) => row.name);
}
