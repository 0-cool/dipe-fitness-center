"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { GYM } from "@/content/gym";
import type { Role } from "@/server/gym/rule";

const DAILY = [
  { href: "/admin", name: "Recepción" },
  { href: "/admin/clientes", name: "Clientes" },
  { href: "/admin/vencimientos", name: "Vencimientos" },
  { href: "/admin/caja", name: "Caja" },
];
const OWNER = [
  { href: "/admin/planes", name: "Planes" },
  { href: "/admin/mensajes", name: "Mensajes" },
  { href: "/admin/personal", name: "Personal" },
];

export function Nav({ role, name }: { role: Role; name: string }) {
  const path = usePathname();
  const here = (href: string) => (href === "/admin" ? path === href || path.startsWith("/admin/asistencia") : path === href || path.startsWith(`${href}/`));
  const link = (href: string, label: string) => (
    <Link key={href} href={href} prefetch={false} aria-current={here(href) ? "page" : undefined}>
      {label}
    </Link>
  );
  const rest = [...(role === "owner" ? OWNER : []), { href: "/admin/cuenta", name: "Mi cuenta" }];

  const more = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (more.current) more.current.open = false;
  }, [path]);

  return (
    <>
      <nav className="side" aria-label="Secciones">
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG gains nothing from the image optimizer */}
        <img src="/brand/dipe-logo-white.svg" width={720} height={302} alt={GYM.name} />
        {DAILY.map((s) => link(s.href, s.name))}
        {role === "owner" && <div style={{ height: 22 }} />}
        {role === "owner" && OWNER.map((s) => link(s.href, s.name))}
        <div className="who">{link("/admin/cuenta", name)}</div>
      </nav>
      <nav className="tabs" aria-label="Secciones">
        {DAILY.map((s) => link(s.href, s.name === "Vencimientos" ? "Vencen" : s.name))}
        <details ref={more}>
          <summary data-here={rest.some((s) => here(s.href)) || undefined}>Más</summary>
          <div className="more">{rest.map((s) => link(s.href, s.name))}</div>
        </details>
      </nav>
    </>
  );
}
