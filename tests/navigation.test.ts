import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCENES } from "@/content/scenes";
import { CUT_SECONDS, Director } from "@/film/director";
import { commandFor, SwipeReader, WheelReader } from "@/film/gestures";
import { LOAD, poundsAt } from "@/film/load";
import { Pace } from "@/film/pace";
import { SHOTS } from "@/film/set/shots";
import { playCurve, playCurveInverse, Track } from "@/film/timeline";

const play = (d: Director, from: number, seconds: number, fps = 60) => {
  let now = from;
  for (let i = 0; i < seconds * fps; i++) d.tick((now += 1000 / fps));
  return now;
};

describe("director", () => {
  it("rests on the first scene and never moves on its own", () => {
    const d = new Director(8);
    play(d, 0, 30);
    expect(d.position).toBe(0);
    expect(d.playing).toBe(false);
  });

  it("plays one scene per step and stops exactly on it", () => {
    const d = new Director(8);
    d.step(1, 0);
    play(d, 0, CUT_SECONDS + 0.1);
    expect(d.position).toBe(1);
    expect(d.playing).toBe(false);
  });

  it("ignores extra steps early in a cut and takes them late in it", () => {
    const d = new Director(8);
    d.step(1, 0);
    let now = play(d, 0, 0.4);
    expect(d.step(1, now)).toBe(false);
    expect(d.target).toBe(1);
    now = play(d, now, CUT_SECONDS * 0.6);
    expect(d.step(1, now)).toBe(true);
    play(d, now, 4);
    expect(d.position).toBe(2);
  });

  it("stops at both ends", () => {
    const d = new Director(3);
    expect(d.step(-1, 0)).toBe(false);
    d.go(99, 0);
    play(d, 0, 6);
    expect(d.position).toBe(2);
    expect(d.step(1, 9000)).toBe(false);
  });

  it("turns back mid-cut without a jump", () => {
    const d = new Director(8);
    d.step(1, 0);
    let now = play(d, 0, 0.5);
    const before = d.position;
    d.go(0, now);
    d.tick((now += 16));
    expect(Math.abs(d.position - before)).toBeLessThan(0.05);
    play(d, now, 4);
    expect(d.position).toBe(0);
  });

  it("announces leaving, arriving and resting once each, in order", () => {
    const log: string[] = [];
    const d = new Director(8, 0, {
      onLeave: (to) => log.push(`leave ${to}`),
      onArrive: (s) => log.push(`arrive ${s}`),
      onRest: (s) => log.push(`rest ${s}`),
    });
    d.go(5, 0);
    play(d, 0, 6);
    expect(log).toEqual(["leave 5", "arrive 5", "rest 5"]);
  });
});

describe("wheel", () => {
  it("turns one trackpad fling, tail included, into one step", () => {
    const w = new WheelReader();
    let steps = 0;
    for (let i = 0, v = 90; v > 0.5; i++, v *= 0.94) steps += Math.abs(w.read(v, i * 16));
    expect(steps).toBe(1);
  });

  it("sees a second push inside the first one's tail", () => {
    const w = new WheelReader();
    let steps = 0;
    let t = 0;
    for (let v = 80; v > 6; v *= 0.92) steps += w.read(v, (t += 16));
    for (let v = 80; v > 6; v *= 0.92) steps += w.read(v, (t += 16));
    expect(steps).toBe(2);
  });

  it("steps once per notch when a mouse wheel is turned slowly, in both directions", () => {
    const w = new WheelReader();
    expect(w.read(100, 0)).toBe(1);
    expect(w.read(100, 400)).toBe(1);
    expect(w.read(-100, 420)).toBe(-1);
  });

  it("ignores a brush of the trackpad", () => {
    const w = new WheelReader();
    expect(w.read(4, 0)).toBe(0);
    expect(w.read(5, 16)).toBe(0);
  });
});

describe("swipe", () => {
  it("steps once per swipe: up and left go forward, down and right go back", () => {
    const s = new SwipeReader();
    const swipe = (dx: number, dy: number) => {
      s.start(100, 300);
      const first = s.move(100 + dx, 300 + dy);
      return [first, s.move(100 + dx * 3, 300 + dy * 3)];
    };
    expect(swipe(0, -60)).toEqual([1, 0]);
    expect(swipe(-60, 5)).toEqual([1, 0]);
    expect(swipe(4, 60)).toEqual([-1, 0]);
    expect(swipe(60, 0)).toEqual([-1, 0]);
    expect(swipe(0, -10)).toEqual([0, 0]);
  });
});

describe("keys", () => {
  const key = (k: string, extra = {}) => ({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
  it("follows the brief", () => {
    const map = { ArrowDown: "next", ArrowRight: "next", ArrowUp: "back", ArrowLeft: "back", " ": "next", Home: "first", End: "last" };
    for (const [k, command] of Object.entries(map)) expect(commandFor(key(k), false)).toBe(command);
  });
  it("leaves Space to a focused button, and browser shortcuts alone", () => {
    expect(commandFor(key(" "), true)).toBeNull();
    expect(commandFor(key("ArrowLeft", { altKey: true }), false)).toBeNull();
  });
});

describe("pace", () => {
  /** Runs frames whose length depends on the resolution, and returns the last verdict that was not "keep". */
  const run = (pace: Pace, frameTime: (sharpness: number) => number, frames = 120) => {
    let now = 1;
    for (let i = 0; i < frames; i++) if (pace.frame((now += frameTime(pace.sharpness))) === "stills") return "stills";
    return pace.sharpness;
  };
  it("leaves a fast device at full resolution", () => expect(run(new Pace(), () => 16.7)).toBe(1));
  it("lowers resolution until a slow device keeps up", () => {
    const sharpness = run(new Pace(), (s) => 48 * s * s);
    expect(sharpness).toBeLessThan(1);
    expect(sharpness).toBeGreaterThan(0.45);
  });
  it("goes back to sharp when resolution was not the problem", () => expect(run(new Pace(), () => 33.3)).toBeCloseTo(1));
  it("gives up quickly on a device that cannot draw it", () => expect(run(new Pace(), () => 600, 5)).toBe("stills"));
  it("does not mistake a pause between scenes for a slow frame", () => {
    const pace = new Pace();
    pace.frame(1000);
    pace.rest();
    for (let i = 0; i < 40; i++) expect(pace.frame(60_000 + i * 16)).toBe("keep");
  });
});

describe("the scenes", () => {
  it("take the bar from empty to four plates a side", () => {
    expect(SCENES.map((_, i) => poundsAt(i))).toEqual([45, 135, 225, 315, 365, 385, 395, 400, 405]);
  });

  it("each have a shot, a plate and a still picture of both shapes", () => {
    expect(SHOTS).toHaveLength(SCENES.length);
    expect([...new Set(LOAD.map((l) => l.scene))]).toEqual(SCENES.slice(1).map((_, i) => i + 1));
    for (const { id } of SCENES) for (const shape of ["wide", "tall"]) expect(existsSync(`public/film/${id}-${shape}.webp`), `${id}-${shape}`).toBe(true);
  });
});

describe("timeline", () => {
  it("can be read backwards", () => {
    for (const u of [0, 0.1, 0.35, 0.5, 0.8, 1]) expect(playCurveInverse(playCurve(u))).toBeCloseTo(u, 5);
  });
  it("passes through every key without overshooting", () => {
    const t = new Track([[0], [10], [10], [4]]);
    for (let p = 0; p <= 3; p += 0.01) {
      const [v] = t.sample(p, []);
      expect(v).toBeGreaterThanOrEqual(-1e-9);
      expect(v).toBeLessThanOrEqual(10 + 1e-9);
    }
    expect(t.sample(3, [])[0]).toBe(4);
  });
});
