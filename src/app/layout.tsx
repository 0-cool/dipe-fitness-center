import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { GYM } from "@/content/gym";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

const archivo = localFont({
  src: "../fonts/archivo-variable.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  display: "swap",
});

const title = `${GYM.name} | Gimnasio en ${GYM.city}`;
const description =
  "Gimnasio en Santo Domingo. Precios, horario y ubicación. Entrenamiento personalizado, nutrición y suplementos. Abrimos de lunes a viernes desde las 5:00 a.m.";

const site = siteUrl();

export const metadata: Metadata = {
  metadataBase: site ? new URL(site) : undefined,
  title,
  description,
  alternates: site ? { canonical: "/" } : undefined,
  openGraph: { type: "website", locale: "es_DO", siteName: GYM.name, title, description, url: site },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-DO" className={archivo.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
