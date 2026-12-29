"use client";

import { Door } from "@/admin/Door";

/** Anything unexpected before the panel opens. */
export default function Failed({ reset }: { error: Error; reset: () => void }) {
  return (
    <Door title="No se pudo cargar">
      <p style={{ marginBottom: 24 }}>Revisa la conexión y prueba otra vez.</p>
      <button type="button" className="btn" onClick={reset}>
        Probar otra vez
      </button>
    </Door>
  );
}
