export type Verdict = "keep" | "resize" | "stills";

const STEP = 0.7;
const SOFTEST = 0.5;
const SAMPLE = 14;

/**
 * Watches how long frames take while the film moves. Slow devices get fewer
 * pixels; devices too slow for that get the still frames.
 */
export class Pace {
  /** Share of the usual moving resolution to draw at. */
  sharpness = 1;

  private frames = 0;
  private total = 0;
  private last = 0;
  /** Frame time at full resolution, once we know it is slow. */
  private slow = 0;
  private settled = false;

  /** The film stopped. The wait until it moves again is not a slow frame. */
  rest() {
    this.last = 0;
  }

  frame(now: number): Verdict {
    if (this.last) {
      this.frames++;
      this.total += now - this.last;
    }
    this.last = now;
    const average = this.total / Math.max(1, this.frames);
    if (this.frames >= 4 && average > 300) return "stills";
    if (this.settled || this.frames < SAMPLE) return "keep";

    this.frames = this.total = 0;
    if (average <= 27) return "keep";
    if (this.sharpness * STEP >= SOFTEST - 0.02) {
      // Screens refresh in steps, so a first drop can help and not show yet. Go all the way before judging.
      this.slow ||= average;
      this.sharpness *= STEP;
      return "resize";
    }
    this.settled = true;
    if (average > 90) return "stills";
    if (average <= this.slow * 0.88) return "keep";
    // Fewer pixels did not help, so something else sets the pace, such as a battery saver.
    this.sharpness = 1;
    return "resize";
  }
}
