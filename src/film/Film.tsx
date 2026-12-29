"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoadBar } from "./LoadBar";
import { createProjector, type Mode, type Projector } from "./projector";
import "./film.css";

export type FilmScene = {
  id: string;
  name: string;
  /** Where the words sit, opposite the picture. */
  place: "center" | "left" | "right";
  words: ReactNode;
};

type Props = {
  scenes: readonly FilmScene[];
  /** Logo and shortcuts, on screen throughout. */
  header: ReactNode;
};

/**
 * The stage. Words are ordinary server-rendered HTML; this component only
 * decides which scene is showing. With no JavaScript the scenes read as a page.
 */
export function Film({ scenes, header }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const projector = useRef<Projector>(null);
  const [scene, setScene] = useState(0);
  const [words, setWords] = useState<number | null>(0);
  const [seated, setSeated] = useState(0);
  const [mode, setMode] = useState<Mode>("page");
  const ids = scenes.map((s) => s.id).join(" ");

  useEffect(() => {
    const running = createProjector({
      stage: stage.current!,
      canvas: canvas.current!,
      ids: ids.split(" "),
      onScene: setScene,
      onWords: setWords,
      onSeated: setSeated,
      onMode: setMode,
    });
    projector.current = running;
    return () => running.destroy();
  }, [ids]);

  // Words leaving the screen must not keep keyboard focus.
  useEffect(() => {
    const focused = document.activeElement;
    if (focused?.closest("[data-scene][inert]")) stage.current?.focus({ preventScroll: true });
  }, [scene]);

  return (
    <div ref={stage} className="film" data-mode={mode} data-at={scene === 0 ? "start" : "away"} tabIndex={-1}>
      <canvas ref={canvas} className="film-picture" aria-hidden />
      {mode === "stills" && (
        <div className="film-stills" aria-hidden>
          {scenes.map(({ id }, i) =>
            Math.abs(i - scene) <= 1 ? (
              <picture key={id} data-on={i === scene || undefined}>
                <source media="(max-aspect-ratio: 1/1)" srcSet={`film/${id}-tall.webp`} />
                <img src={`film/${id}-wide.webp`} alt="" decoding="async" />
              </picture>
            ) : null,
          )}
        </div>
      )}

      {header}

      <main className="film-scenes">
        {scenes.map(({ id, place, words: copy }, i) => (
          <section
            key={id}
            id={id}
            data-scene
            data-place={place}
            data-on={words === i || undefined}
            inert={mode !== "page" && scene !== i}
            aria-labelledby={`${id}-title`}
          >
            <div className="film-words" data-words>
              {copy}
            </div>
          </section>
        ))}
      </main>

      <LoadBar
        scenes={scenes}
        scene={scene}
        seated={seated}
        onStep={(command) => projector.current?.send(command)}
      />
    </div>
  );
}
