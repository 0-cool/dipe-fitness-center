import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <div className="head">
        <h1>No encontramos eso</h1>
      </div>
      <div className="empty">
        <p>Puede que el número esté mal escrito.</p>
        <div className="group">
          <Link className="btn" href="/admin/clientes">
            Ver clientes
          </Link>
        </div>
      </div>
    </>
  );
}
