import { clamp01, playCurve } from "./timeline";

/** Seconds from one scene to the next. */
export const CUT_SECONDS = 2.1;
/** Until this much of a cut has played, further steps are ignored: one gesture, one scene. */
const GATE = 0.6;
/** When the words of the scene we are heading to may appear. */
const ARRIVE = 0.46;
const ARRIVE_FAR = 0.72;

type Events = {
  /** The film starts moving towards a scene. */
  onLeave?: (to: number, from: number) => void;
  /** The scene is close enough to show its words. */
  onArrive?: (scene: number) => void;
  /** The film has come to rest. */
  onRest?: (scene: number) => void;
};

/**
 * Runs the film. There is one playhead; every command moves it to a whole
 * number and stops. Nothing loops and nothing advances on its own.
 */
export class Director {
  /** Where the film is, in scenes. 1.5 is halfway between the second and third. */
  position: number;
  target: number;
  playing = false;

  private from = 0;
  private startedAt = 0;
  private seconds = 1;
  private push = 0;
  private speed = 0;
  private lastTick = 0;
  private arrived = true;

  constructor(
    readonly count: number,
    start = 0,
    private readonly events: Events = {},
  ) {
    this.position = this.target = this.clamp(start);
  }

  /** One scene forward (1) or back (-1). Returns whether the step was taken. */
  step(direction: 1 | -1, now: number): boolean {
    if (this.playing && this.progress(now) < GATE) return false;
    return this.go(this.target + direction, now);
  }

  /** Straight to a scene, however far. Always obeyed. */
  go(scene: number, now: number): boolean {
    const to = this.clamp(scene);
    if (to === this.target) return false;
    const before = this.target;
    this.target = to;
    this.from = this.position;
    // Keep the current speed, so changing direction mid-cut never jerks.
    this.push = this.playing ? this.speed : 0;
    this.startedAt = this.lastTick = now;
    const distance = Math.abs(to - this.position);
    this.seconds = distance <= 1 ? CUT_SECONDS * Math.max(0.45, distance) ** 0.5 : Math.min(3.8, CUT_SECONDS + (distance - 1) * 0.36);
    this.playing = true;
    this.arrived = false;
    this.events.onLeave?.(to, before);
    return true;
  }

  /** Cuts to a scene without playing the move. */
  jump(scene: number) {
    const to = this.clamp(scene);
    const before = this.target;
    this.target = this.position = to;
    this.playing = false;
    this.speed = 0;
    if (to !== before) this.events.onLeave?.(to, before);
    this.arrive();
    this.events.onRest?.(to);
  }

  /** Advances to a moment in time. Returns true while there is more to play. */
  tick(now: number): boolean {
    if (!this.playing) return false;
    const u = this.progress(now);
    const previous = this.position;
    const carried = this.push * this.seconds * u * (1 - u) ** 3;
    this.position = this.clamp(this.from + (this.target - this.from) * playCurve(u) + carried);
    const dt = (now - this.lastTick) / 1000;
    if (dt > 0) this.speed = (this.position - previous) / dt;
    this.lastTick = now;
    if (u >= (Math.abs(this.target - this.from) > 1.2 ? ARRIVE_FAR : ARRIVE)) this.arrive();
    if (u < 1) return true;
    this.position = this.target;
    this.playing = false;
    this.speed = 0;
    this.events.onRest?.(this.target);
    return false;
  }

  private arrive() {
    if (this.arrived) return;
    this.arrived = true;
    this.events.onArrive?.(this.target);
  }

  private progress(now: number) {
    return clamp01((now - this.startedAt) / 1000 / this.seconds);
  }

  private clamp(scene: number) {
    return Math.min(this.count - 1, Math.max(0, scene));
  }
}
