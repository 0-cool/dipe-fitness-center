import { Nav } from "@/admin/Nav";
import { enter } from "@/server/auth/session";

/** Each page checks who is asking by itself too: a layout is not run again on every click. */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { staff } = await enter();
  return (
    <div className="admin panel">
      <a className="skip" href="#contenido">
        Saltar al contenido
      </a>
      <Nav role={staff.role} name={staff.name} />
      <main className="page" id="contenido" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
