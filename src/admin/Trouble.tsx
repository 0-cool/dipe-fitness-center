import type { Trouble } from "@/server/db/ready";
import { Door } from "./Door";

const HELP: Record<Trouble, { title: string; text: string; steps: React.ReactNode[] }> = {
  missing: {
    title: "Falta conectar la base de datos",
    text: "La página ya está lista, pero no tiene dónde guardar los clientes y los pagos.",
    steps: [
      <>Crea una base de datos PostgreSQL y copia su dirección de conexión.</>,
      <>
        En Netlify, guárdala en la variable <code>DATABASE_URL</code>.
      </>,
      <>Publica el sitio otra vez y vuelve a esta página.</>,
    ],
  },
  empty: {
    title: "La base de datos está vacía",
    text: "La conexión funciona, pero todavía no se han creado las tablas.",
    steps: [
      <>
        Comprueba que Netlify publica con la orden que trae <code>netlify.toml</code>: ella crea las tablas.
      </>,
      <>Publica el sitio otra vez y vuelve a esta página.</>,
    ],
  },
  unreachable: {
    title: "La base de datos no responde",
    text: "Puede ser algo pasajero. Espera un minuto y recarga la página. Si sigue igual:",
    steps: [
      <>
        Revisa en Netlify que <code>DATABASE_URL</code> sea la dirección completa, con su contraseña.
      </>,
      <>Entra al panel de la base de datos y mira si está en pausa o llegó a su límite.</>,
    ],
  },
};

/** What to do when the admin has nowhere to keep things. */
export function TroublePage({ trouble }: { trouble: Trouble }) {
  const { title, text, steps } = HELP[trouble];
  return (
    <Door title={title} wide>
      <p>{text}</p>
      <ol className="steps">
        {steps.map((step, i) => (
          <li key={i}>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </Door>
  );
}
