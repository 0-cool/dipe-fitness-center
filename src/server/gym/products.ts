import { pesos } from "@/lib/money";
import type { Database, Sql } from "../db";
import { record } from "./log";
import { Rule, ownerOnly, type Staff } from "./rule";

/** Something with one price, like a bottle of water. What changes price each time is written down as it is sold. */
export type Product = { id: number; name: string; priceCents: number; active: boolean };
export type ProductInput = Pick<Product, "name" | "priceCents">;

/** By name, so each one is always in the same place. */
export const listProducts = (sql: Sql, { active }: { active: boolean }) =>
  sql<Product>`
    select id, name, price_cents as "priceCents", active from products where active or not ${active}::boolean
    order by active desc, translate(lower(name), 'áéíóúü', 'aeiouu'), id`;

const taken = (error: unknown) => (error as { constraint?: string }).constraint === "products_name";

export async function saveProduct(db: Database, staff: Staff, id: number | null, { name, priceCents }: ProductInput): Promise<void> {
  ownerOnly(staff);
  try {
    await db.transaction(async (sql) => {
      if (id === null) {
        await sql`insert into products (name, price_cents) values (${name}, ${priceCents})`;
        await record(sql, staff, "Producto nuevo", `${name}, ${pesos(priceCents)}`);
        return;
      }
      const [before] = await sql<ProductInput>`select name, price_cents as "priceCents" from products where id = ${id} for update`;
      if (!before) throw new Rule("Ese producto no existe.");
      await sql`update products set name = ${name}, price_cents = ${priceCents} where id = ${id}`;
      await record(sql, staff, "Producto cambiado", `Ahora ${name}, ${pesos(priceCents)}. Antes ${before.name}, ${pesos(before.priceCents)}`);
    });
  } catch (error) {
    if (taken(error)) throw new Rule(`Ya hay un producto llamado ${name}.`, "name");
    throw error;
  }
}

/** A retired product leaves the counter. What was sold of it stays in the books. */
export async function setProductActive(db: Database, staff: Staff, id: number, active: boolean): Promise<void> {
  ownerOnly(staff);
  try {
    await db.transaction(async (sql) => {
      const [product] = await sql<{ name: string }>`update products set active = ${active} where id = ${id} returning name`;
      if (!product) throw new Rule("Ese producto no existe.");
      await record(sql, staff, active ? "Producto activado" : "Producto retirado", product.name);
    });
  } catch (error) {
    if (taken(error)) throw new Rule("Ya hay otro producto a la venta con ese nombre.");
    throw error;
  }
}
