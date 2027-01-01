import type { Metadata } from "next";
import Link from "next/link";
import { setProductOnSale, storeProduct } from "@/admin/actions/shop";
import { Field, Form, Submit } from "@/admin/Form";
import { UnfoldRow } from "@/admin/Unfold";
import { pesos, toField } from "@/lib/money";
import { enterAsOwner } from "@/server/auth/session";
import { listProducts, type Product } from "@/server/gym/products";

export const metadata: Metadata = { title: "Productos" };

export default async function Products() {
  const { sql } = await enterAsOwner();
  const products = await listProducts(sql, { active: false });
  return (
    <>
      <Link className="back" href="/admin/ventas">
        Ventas
      </Link>
      <div className="head">
        <div>
          <h1>Productos</h1>
          <p>Lo que siempre cuesta lo mismo, como las bebidas. La ropa se escribe al venderla, con el precio de esa pieza.</p>
        </div>
      </div>
      <div className="two" style={{ marginTop: 0 }}>
        <section>
          {products.length === 0 ? (
            <div className="empty">
              <p>Todavía no hay productos. Crea el primero, por ejemplo el agua.</p>
            </div>
          ) : (
            <ul className="rows">
              {products.map((product) => (
                <li key={product.id}>
                  <UnfoldRow
                    label="Cambiar"
                    about={product.name}
                    more={
                      <>
                        <ProductForm product={product} />
                        <Form action={setProductOnSale}>
                          <input type="hidden" name="id" value={product.id} />
                          <input type="hidden" name="active" value={product.active ? "no" : "yes"} />
                          <Submit className="btn text">{product.active ? "Dejar de venderlo" : "Volver a venderlo"}</Submit>
                        </Form>
                      </>
                    }
                  >
                    <span>
                      <span className={product.active ? "name" : "name soft"}>{product.name}</span>
                      {!product.active && <span className="detail">Ya no se vende</span>}
                    </span>
                    <span className="amount">{pesos(product.priceCents)}</span>
                  </UnfoldRow>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 style={{ marginBottom: 18 }}>Producto nuevo</h2>
          <ProductForm />
        </section>
      </div>
    </>
  );
}

function ProductForm({ product }: { product?: Product }) {
  return (
    <Form action={storeProduct} clear={!product}>
      {product && <input type="hidden" name="id" value={product.id} />}
      <div className="pair">
        <Field label="Nombre" name="name" defaultValue={product?.name} placeholder="Agua" maxLength={40} autoComplete="off" required />
        <Field label="Precio en pesos" name="price" inputMode="decimal" defaultValue={product && toField(product.priceCents)} placeholder="25" autoComplete="off" required />
      </div>
      <Submit className={product ? "btn plain" : "btn"}>{product ? "Guardar cambios" : "Crear producto"}</Submit>
    </Form>
  );
}
