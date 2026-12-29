import { CUT_SECONDS, Director } from "./director";
import { commandFor, SwipeReader, WheelReader, wheelDelta, type Command } from "./gestures";
import { LAND } from "./load";
import { Pace } from "./pace";
import type { FilmSet, Quality } from "./set/film-set";
import { clamp01, playCurveInverse, smooth } from "./timeline";

/**
 * page: plain HTML, before or without JavaScript. loading: words and controls
 * work, picture on its way. live: the real-time film. stills: one photograph
 * per scene, for reduced motion and devices without 3D.
 */
export type Mode = "page" | "loading" | "live" | "stills";

export type Projector = {
  send(command: Command): void;
  go(scene: number): void;
  destroy(): void;
};

type Options = {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Scene ids, in order. */
  ids: readonly string[];
  /** The scene the film is at or moving to. */
  onScene(scene: number): void;
  /** The scene whose words should be on screen, or null while the camera is moving. */
  onWords(scene: number | null): void;
  /** The last scene whose plates are on the bar. */
  onSeated(scene: number): void;
  onMode(mode: Mode): void;
};

const OPENING_SECONDS = 2.6;
const CONTROLS = "a, button, input, textarea, select, summary, [contenteditable]";
/** Pixels per frame, at most, while the film moves and once it rests. */
const PIXELS: Record<Quality, { moving: number; resting: number }> = {
  high: { moving: 2_600_000, resting: 4_200_000 },
  medium: { moving: 600_000, resting: 2_600_000 },
  low: { moving: 900_000, resting: 2_200_000 },
};

/** Graphics that share the processor's memory. They run the film well with less to do per pixel. */
const INTEGRATED = /intel|uhd|iris|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|microsoft basic|llvmpipe|swiftshader/i;

function chooseQuality(): Quality {
  const phone = matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) < 600;
  if (phone) return "low";
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  const name = String((info && gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)) ?? gl?.getParameter(gl.RENDERER) ?? "");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return INTEGRATED.test(name) || (navigator.hardwareConcurrency ?? 8) <= 4 ? "medium" : "high";
}

/**
 * Connects the visitor to the film: reads wheel, touch, keys and links, drives
 * the director, and draws. Frames are drawn only while something is moving, so
 * a scene at rest costs nothing.
 */
export function createProjector({ stage, canvas, ids, onScene, onWords, onSeated, onMode }: Options): Projector {
  const cleanup = new AbortController();
  const { signal } = cleanup;
  const indexOf = (hash: string) => ids.indexOf(decodeURIComponent(hash.replace(/^#/, "")));
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const quality = calm ? "low" : chooseQuality();

  let mode: Mode = "loading";
  let set: FilmSet | null = null;
  let raf = 0;
  let seated = -1;
  let openedAt = 0;
  const pace = new Pace();
  const sway = { x: 0, y: 0, toX: 0, toY: 0 };

  const director = new Director(ids.length, Math.max(0, indexOf(location.hash)), {
    onLeave(to) {
      onScene(to);
      onWords(null);
    },
    onArrive: (scene) => onWords(scene),
    onRest(scene) {
      const url = scene === 0 ? location.pathname + location.search : `#${ids[scene]}`;
      try {
        history.replaceState(history.state, "", url);
      } catch {
        // Some embedded viewers do not allow it. The film works without it.
      }
    },
  });

  const settle = () => {
    const cut = Math.floor(director.position);
    const landed = playCurveInverse(director.position - cut) >= LAND ? cut + 1 : cut;
    if (landed !== seated) onSeated((seated = landed));
    // The logo travels from the title position to the corner as the film leaves scene one.
    stage.style.setProperty("--away", smooth(clamp01(director.position / 0.62)).toFixed(4));
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = stage;
    for (const words of stage.querySelectorAll<HTMLElement>("[data-words]")) {
      const { paddingTop, paddingBottom } = getComputedStyle(words.parentElement!);
      words.toggleAttribute("data-long", words.scrollHeight > h - parseFloat(paddingTop) - parseFloat(paddingBottom) + 2);
    }
    if (!set || !w || !h) return;
    const { moving, resting } = PIXELS[quality];
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(resting / (w * h)));
    const motion = Math.min(1, Math.sqrt(moving / (w * h)) / ratio) * pace.sharpness;
    set.resize(w, h, ratio, motion);
  };

  const frame = (now: number) => {
    raf = 0;
    if (mode !== "live" || !set) return;
    const moving = director.tick(now);
    settle();
    const opening = openedAt ? clamp01((now - openedAt) / 1000 / OPENING_SECONDS) : 1;
    sway.x += (sway.toX - sway.x) * 0.085;
    sway.y += (sway.toY - sway.y) * 0.085;
    const swaying = Math.abs(sway.toX - sway.x) + Math.abs(sway.toY - sway.y) > 0.002;
    const atRest = !moving && !swaying && opening >= 1;
    set.render(director.position, { opening, swayX: sway.x, swayY: sway.y, cutSeconds: CUT_SECONDS, atRest });
    if (moving) {
      const verdict = pace.frame(now);
      if (verdict === "stills") return showStills();
      if (verdict === "resize") resize();
    } else pace.rest();
    if (atRest) stage.dataset.rest = "";
    else wake();
  };

  function wake() {
    if (raf || mode !== "live") return;
    delete stage.dataset.rest;
    raf = requestAnimationFrame(frame);
  }

  function showStills() {
    if (mode === "stills") return;
    mode = "stills";
    cancelAnimationFrame(raf);
    raf = 0;
    set?.dispose();
    set = null;
    director.jump(director.target);
    settle();
    onMode(mode);
  }

  const play = (move: () => boolean) => {
    if (!move()) return;
    if (mode === "live") wake();
    else {
      // Without the live film there is no camera move to wait for: cut.
      director.jump(director.target);
      settle();
    }
  };

  const go = (scene: number) => play(() => director.go(scene, performance.now()));
  const send = (command: Command) => {
    if (command === "first") go(0);
    else if (command === "last") go(ids.length - 1);
    else play(() => director.step(command === "next" ? 1 : -1, performance.now()));
  };

  /** Lets a scene's words scroll first when they do not fit, for example at 200% zoom. */
  const canScroll = (target: EventTarget | null, direction: 1 | -1) => {
    const words = target instanceof Element ? target.closest<HTMLElement>("[data-words]") : null;
    if (!words || words.scrollHeight <= words.clientHeight + 2) return false;
    return direction > 0 ? words.scrollTop + words.clientHeight < words.scrollHeight - 2 : words.scrollTop > 2;
  };

  /* Wheel and trackpad */
  const wheel = new WheelReader();
  stage.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) return; // pinch zoom
      const delta = wheelDelta(e, stage.clientHeight);
      if (canScroll(e.target, delta > 0 ? 1 : -1)) return;
      e.preventDefault();
      const direction = wheel.read(delta, e.timeStamp);
      if (direction) send(direction > 0 ? "next" : "back");
    },
    { passive: false, signal },
  );

  /* Touch */
  const swipe = new SwipeReader();
  stage.addEventListener("pointerdown", (e) => e.pointerType !== "mouse" && e.isPrimary && swipe.start(e.clientX, e.clientY), { signal });
  stage.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "mouse") {
        sway.toX = (e.clientX / innerWidth) * 2 - 1;
        sway.toY = (e.clientY / innerHeight) * 2 - 1;
        wake();
        return;
      }
      const direction = swipe.move(e.clientX, e.clientY);
      if (direction) send(direction > 0 ? "next" : "back");
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel"] as const) stage.addEventListener(type, () => swipe.end(), { signal });

  /* Keyboard */
  addEventListener(
    "keydown",
    (e) => {
      const focus = e.target instanceof Element ? e.target : null;
      if (e.defaultPrevented || focus?.closest("input, textarea, select, [contenteditable]")) return;
      const command = commandFor(e, Boolean(focus?.closest(CONTROLS)));
      if (!command) return;
      e.preventDefault();
      if (!e.repeat || !director.playing) send(command);
    },
    { signal },
  );

  /* Links between scenes, and the address bar */
  stage.addEventListener(
    "click",
    (e) => {
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      const scene = link ? indexOf(link.hash) : -1;
      if (scene < 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      go(scene);
    },
    { signal },
  );
  addEventListener("hashchange", () => go(Math.max(0, indexOf(location.hash))), { signal });

  const observer = new ResizeObserver(() => {
    resize();
    wake();
  });
  observer.observe(stage);

  canvas.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      if (!signal.aborted) showStills();
    },
    { signal },
  );

  document.documentElement.dataset.film = "";
  onMode(mode);
  onScene(director.target);
  onWords(director.target);
  settle();

  if (calm) showStills();
  else
    (async () => {
      try {
        const fontFamily = getComputedStyle(stage).fontFamily;
        // The plates are lettered with the site's font. If it cannot load, the next in line will do.
        const lettering = document.fonts.load(`900 40px ${fontFamily}`, "45").catch(() => []);
        const [{ createFilmSet }] = await Promise.all([import("./set/film-set"), lettering]);
        if (signal.aborted) return;
        const ready = await createFilmSet(canvas, { quality, fontFamily });
        if (signal.aborted) return ready.dispose();
        set = ready;
        mode = "live";
        resize();
        openedAt = performance.now();
        onMode(mode);
        wake();
      } catch (error) {
        if (signal.aborted) return;
        console.info("DIPE: showing still frames instead of the live film.", error);
        showStills();
      }
    })();

  return {
    send,
    go,
    destroy() {
      delete document.documentElement.dataset.film;
      cleanup.abort();
      observer.disconnect();
      cancelAnimationFrame(raf);
      mode = "stills";
      set?.dispose();
      set = null;
    },
  };
}
