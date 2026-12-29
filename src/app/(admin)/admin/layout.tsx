import type { Metadata } from "next";
import "@/admin/admin.css";

/** Nothing on the public site links here: people get in by typing the address. */
export const metadata: Metadata = {
  title: { default: "Administración | DIPE", template: "%s | DIPE" },
  description: null,
  openGraph: null,
  twitter: null,
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
