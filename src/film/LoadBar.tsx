import { LOAD, poundsAt } from "./load";

type Props = {
  scenes: readonly { id: string; name: string }[];
  scene: number;
  seated: number;
  onStep(command: "next" | "back"): void;
};

/** Plate heights on screen, as a share of a 45. */
const SIZE = { 45: 1, 25: 0.78, 10: 0.56, 5: 0.46, 2.5: 0.38 } as const;

const pounds = (n: number) => `${n} lb`;

/**
 * The film's controls: the end of a barbell. Each scene is a plate; going
 * forward loads it, going back strips it. The number is the weight on the bar.
 */
export function LoadBar({ scenes, scene, seated, onStep }: Props) {
  const last = scenes.length - 1;
  return (
    <nav className="load" aria-label="Escenas">
      <p className="load-weight" aria-hidden>
        <strong>{pounds(poundsAt(seated))}</strong>
        <span>{scenes[scene].name}</span>
      </p>
      <p className="sr-only" role="status">
        {`Escena ${scene + 1} de ${scenes.length}: ${scenes[scene].name}. ${poundsAt(scene)} libras en la barra.`}
      </p>

      <ol className="load-sleeve">
        {scenes.map(({ id, name }, i) => (
          <li key={id}>
            <a href={`#${id}`} aria-label={name} aria-current={i === scene ? "step" : undefined} data-loaded={i <= seated || undefined}>
              {i === 0 ? (
                <i className="load-collar" />
              ) : (
                LOAD.filter((l) => l.scene === i).map((l) => (
                  <i key={l.lb} style={{ "--size": "clamp" in l ? 0.26 : SIZE[l.lb] } as React.CSSProperties} />
                ))
              )}
              <span aria-hidden>{name}</span>
            </a>
          </li>
        ))}
      </ol>

      <div className="load-steps">
        {/* aria-disabled, not disabled: the button keeps focus when the film reaches an end. */}
        <button type="button" onClick={() => onStep("back")} aria-disabled={scene === 0} aria-label="Escena anterior">
          <Arrow up />
        </button>
        <button type="button" onClick={() => onStep("next")} aria-disabled={scene === last} aria-label="Escena siguiente">
          <Arrow />
        </button>
      </div>
    </nav>
  );
}

function Arrow({ up = false }: { up?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d={up ? "M12 19V5M5.5 11.5 12 5l6.5 6.5" : "M12 5v14M5.5 12.5 12 19l6.5-6.5"} />
    </svg>
  );
}
