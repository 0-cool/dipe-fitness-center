import { clock, GYM, instagramUrl, whatsappUrl } from "@/content/gym";
import { SCENES, WHATSAPP_MESSAGE, type SceneCopy } from "@/content/scenes";
import { Film, type FilmScene } from "@/film/Film";
import { typeLoad } from "@/film/load";

type Id = (typeof SCENES)[number]["id"];

const PLACE: Record<Id, FilmScene["place"]> = {
  inicio: "center",
  gimnasio: "left",
  entrenamiento: "left",
  disciplina: "left",
  nutricion: "right",
  comunidad: "left",
  visitanos: "left",
  empieza: "center",
};

const whatsapp = whatsappUrl(WHATSAPP_MESSAGE);

export default function Home() {
  return (
    <>
      {/* Runs before the first paint, so the page never flashes as a stack of scenes. */}
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.dataset.film=''" }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <Film scenes={SCENES.map((scene, i) => ({ id: scene.id, name: scene.name, place: PLACE[scene.id], words: <Words scene={scene} index={i} /> }))} header={<Header />} />
    </>
  );
}

function Header() {
  return (
    <header className="film-header">
      <a className="film-logo" href="#inicio">
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG gains nothing from the image optimizer */}
        <img src="brand/dipe-logo-white.svg" width={720} height={302} alt={`${GYM.name}, ir al inicio`} fetchPriority="high" />
      </a>
      <nav aria-label="Accesos directos">
        <a href="#visitanos">
          Horario<span className="optional">&nbsp;y ubicación</span>
        </a>
        <a href={whatsapp}>WhatsApp</a>
      </nav>
    </header>
  );
}

function Words({ scene, index }: { scene: SceneCopy & { id: Id }; index: number }) {
  const { weight, width } = typeLoad(index);
  const Title = index === 0 ? "h1" : "h2";
  return (
    <>
      <Title id={`${scene.id}-title`} style={{ "--weight": weight, "--width": width } as React.CSSProperties}>
        {index === 0 && <span className="sr-only">{GYM.name}. </span>}
        {scene.title}
      </Title>
      {scene.text && <p>{scene.text}</p>}
      {scene.id === "comunidad" && (
        <div className="film-actions">
          <a className="quiet" href={instagramUrl}>
            @{GYM.instagram} en Instagram
          </a>
        </div>
      )}
      {scene.id === "visitanos" && <Visit />}
      {scene.id === "empieza" && (
        <div className="film-actions">
          <a className="cta" href={whatsapp}>
            Escribir por WhatsApp
          </a>
          <a className="quiet" href={`tel:+${GYM.phone}`}>
            Llamar al {GYM.phoneLabel}
          </a>
        </div>
      )}
    </>
  );
}

function Visit() {
  return (
    <div className="visit">
      <dl className="hours">
        {GYM.hours.map(({ label, open }) => (
          <div key={label} style={{ display: "contents" }}>
            <dt>{label}</dt>
            <dd>
              {open.length === 0
                ? "Cerrado"
                : open.map(([from, to]) => (
                    <span key={from}>
                      {clock(from)} a {clock(to)}
                    </span>
                  ))}
            </dd>
          </div>
        ))}
      </dl>
      <div>
        <address>
          {GYM.street}
          <br />
          {GYM.city}
        </address>
        <a className="cta" href={GYM.mapsUrl}>
          Cómo llegar
        </a>
      </div>
    </div>
  );
}

/** What search engines and map apps read. */
const structuredData = {
  "@context": "https://schema.org",
  "@type": "ExerciseGym",
  name: GYM.name,
  telephone: `+${GYM.phone}`,
  sameAs: [instagramUrl],
  hasMap: GYM.mapsUrl,
  address: { "@type": "PostalAddress", streetAddress: GYM.street, addressLocality: GYM.city, postalCode: GYM.postalCode, addressCountry: "DO" },
  geo: { "@type": "GeoCoordinates", ...GYM.coordinates },
  openingHoursSpecification: GYM.hours.flatMap(({ days, open }) =>
    open.map(([opens, closes]) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens, closes })),
  ),
};
