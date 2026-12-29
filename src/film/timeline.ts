/**
 * Small maths kit for the film. Everything on screen is a pure function of one
 * number, the playhead: 0 is the first scene at rest, 1 the second, and so on.
 * Going back is the same film played in reverse.
 */

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const rad = (deg: number) => (deg * Math.PI) / 180;

const RUSH = 1.5;

/** How a cut plays: it answers the gesture at once and lands softly. */
export const playCurve = (u: number) => smooth(1 - (1 - clamp01(u)) ** RUSH);

/** Turns distance along a cut back into elapsed time, so impacts keep their timing. */
export const playCurveInverse = (f: number) => {
  const x = clamp01(f);
  const warped = 0.5 - Math.sin(Math.asin(1 - 2 * x) / 3);
  return 1 - (1 - clamp01(warped)) ** (1 / RUSH);
};

/** Progress of a beat that lives between a and b (both 0..1) of a cut. */
export const beat = (u: number, a: number, b: number) => clamp01((u - a) / (b - a));

/** One value per scene, joined by a monotone cubic so no camera ever overshoots. */
export class Track {
  private readonly slopes: number[][];

  constructor(private readonly keys: readonly (readonly number[])[]) {
    const n = keys.length;
    const width = keys[0]?.length ?? 0;
    this.slopes = keys.map(() => new Array<number>(width).fill(0));
    for (let c = 0; c < width; c++) {
      for (let i = 1; i < n - 1; i++) {
        const before = keys[i][c] - keys[i - 1][c];
        const after = keys[i + 1][c] - keys[i][c];
        this.slopes[i][c] = before * after <= 0 ? 0 : (2 * before * after) / (before + after);
      }
    }
  }

  sample(p: number, out: number[]): number[] {
    const last = this.keys.length - 1;
    const x = Math.min(last, Math.max(0, p));
    const i = Math.min(last - 1, Math.floor(x));
    if (last === 0) return Object.assign(out, this.keys[0]);
    const t = x - i;
    const t2 = t * t;
    const t3 = t2 * t;
    const a = this.keys[i];
    const b = this.keys[i + 1];
    const ma = this.slopes[i];
    const mb = this.slopes[i + 1];
    for (let c = 0; c < a.length; c++) {
      out[c] =
        (2 * t3 - 3 * t2 + 1) * a[c] +
        (t3 - 2 * t2 + t) * ma[c] +
        (3 * t2 - 2 * t3) * b[c] +
        (t3 - t2) * mb[c];
    }
    return out;
  }
}

/** Repeatable randomness: the set must look the same on every visit. */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
