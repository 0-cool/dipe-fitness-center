import type { Metadata } from "next";
import { GYM } from "@/content/gym";
import styles from "./not-found.module.css";

export const metadata: Metadata = { title: `Página no encontrada | ${GYM.name}`, robots: { index: false } };

export default function NotFound() {
  return (
    <main className={styles.page}>
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG gains nothing from the image optimizer */}
        <img src="/brand/dipe-logo-white.svg" width={720} height={302} alt={GYM.name} />
        <h1>Esta página no existe.</h1>
        <p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the film needs a full page load */}
          <a href="/">Volver al inicio</a>
        </p>
      </div>
    </main>
  );
}
