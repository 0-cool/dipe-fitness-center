export type Direction = 1 | -1;

/**
 * Reads a stream of wheel events as single pushes. A trackpad keeps sending
 * events long after the fingers lift; that tail must not skip scenes.
 */
export class WheelReader {
  private sum = 0;
  private previous = 0;
  private lastTime = -Infinity;
  private spentAt = -Infinity;
  private spent = false;

  read(delta: number, time: number): Direction | 0 {
    if (!delta) return 0;
    const size = Math.abs(delta);
    const pause = time - this.lastTime;
    const sinceSpent = time - this.spentAt;
    const turned = this.sum !== 0 && Math.sign(delta) !== Math.sign(this.sum);
    // A pause, a change of direction, a clear new surge, or a wheel still being turned.
    const fresh =
      pause > 140 ||
      turned ||
      (this.spent && sinceSpent > 260 && size > this.previous * 1.6 + 8) ||
      (this.spent && sinceSpent > 900 && size >= 90);
    if (fresh) {
      this.sum = 0;
      this.spent = false;
    }
    this.lastTime = time;
    this.previous = this.spent ? this.previous * 0.6 + size * 0.4 : size;
    this.sum += delta;
    if (this.spent || Math.abs(this.sum) < 24) return 0;
    this.spent = true;
    this.spentAt = time;
    return delta > 0 ? 1 : -1;
  }
}

/** Wheel distance in pixels, whatever unit the browser reports, on the dominant axis. */
export const wheelDelta = (e: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">, page: number) => {
  const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? page : 1;
  return (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
};

/** One swipe, one step. Up or left goes forward. */
export class SwipeReader {
  private x = 0;
  private y = 0;
  private live = false;

  start(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.live = true;
  }

  move(x: number, y: number): Direction | 0 {
    if (!this.live) return 0;
    const dx = x - this.x;
    const dy = y - this.y;
    const travel = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (Math.abs(travel) < 42) return 0;
    this.live = false;
    return travel < 0 ? 1 : -1;
  }

  end() {
    this.live = false;
  }
}

export type Command = "next" | "back" | "first" | "last";

type Key = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">;

/** What a key means to the film. `onControl` is true while a link or button has focus. */
export function commandFor(e: Key, onControl: boolean): Command | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  switch (e.key) {
    case "ArrowDown":
    case "ArrowRight":
    case "PageDown":
      return "next";
    case "ArrowUp":
    case "ArrowLeft":
    case "PageUp":
      return "back";
    case " ":
      // Space presses the focused link or button; only otherwise does it play on.
      return onControl ? null : e.shiftKey ? "back" : "next";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}
