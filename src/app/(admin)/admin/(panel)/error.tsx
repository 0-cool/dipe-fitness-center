"use client";

export default function Failed({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <div className="head">
        <h1>No se pudo cargar</h1>
      </div>
      <div className="empty">
        <p>Revisa la conexión y prueba otra vez. Nada de lo que ya guardaste se pierde.</p>
        <div className="group">
          <button type="button" className="btn" onClick={reset}>
            Probar otra vez
          </button>
        </div>
      </div>
    </>
  );
}
