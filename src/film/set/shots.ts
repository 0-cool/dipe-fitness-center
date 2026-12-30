/**
 * The shot list. One entry per scene, in film order. Everything between two
 * scenes is worked out from these, so this is the file to edit to reframe,
 * relight or refocus a scene.
 */

type Framing = {
  /** What the camera looks at, in metres. The bar is centred on x 0, y 1.28, z 0. */
  look: [number, number, number];
  /** Degrees around the bar: 0 is the front, 90 looks along it from the right end. */
  around: number;
  /** Degrees above the bar. */
  above: number;
  distance: number;
  /** Vertical field of view in degrees. Small is a long lens. */
  lens: number;
  /** Slides the picture sideways and up without changing perspective, to clear room for words. */
  shift: [number, number];
  /** How quickly things fall out of focus. */
  blur: number;
  /** Metres from the camera to what is sharp. Defaults to `distance`. */
  focus?: number;
  /** Darkens the left, right and bottom of the frame, 0 to 1, so words stay readable. */
  shade: [number, number, number];
};

type Lighting = {
  /** Lamp over the main bar, then its radius on the floor. */
  pool: number;
  spread: number;
  /** Moving key light: x, y, z and level. */
  key: [number, number, number, number];
  /** Light in the room as seen in the steel: level, then rotation in degrees. */
  shine: number;
  turn: number;
  /** The four long lamps, left to right. */
  tubes: [number, number, number, number];
  /** Sky before sunrise. */
  dawn: number;
  /** Everyone else's racks: lamps, and how much they show in the dark. */
  others: number;
  exposure: number;
  /** How much the floor mirrors. */
  gloss: number;
  /** Glow of the city sky behind the fence. */
  night: number;
  /** Moves the main lamp forward from the bar to where the lifter would stand. */
  step: number;
};

export type Shot = {
  /** Screens wider than they are tall. */
  wide: Framing;
  /** Phones held upright. */
  tall: Framing;
  light: Lighting;
};

export const SHOTS: Shot[] = [
  {
    // Inicio. The empty bar, square on.
    wide: { look: [0, 1.28, 0], around: 0, above: 3, distance: 3.6, lens: 27, shift: [0, -0.06], blur: 0.6, shade: [0, 0, 0] },
    tall: { look: [0, 1.28, 0], around: 0, above: 14, distance: 3, lens: 8, shift: [0, -0.02], blur: 0.6, shade: [0, 0, 0] },
    light: { pool: 2.4, spread: 1.5, key: [0, 2.7, 1.2, 2], shine: 0.34, turn: 0, tubes: [0, 0, 0, 0], dawn: 0, others: 0, exposure: 1, gloss: 0.6, night: 0, step: 0 },
  },
  {
    // El gimnasio. The lights come up on the room.
    wide: { look: [0.55, 1.42, -1.6], around: -31, above: 1, distance: 6.4, lens: 40, shift: [0.16, 0.05], blur: 0.2, focus: 5.2, shade: [0.8, 0, 0.25] },
    tall: { look: [0.1, 1.5, -1.6], around: -26, above: 2, distance: 7, lens: 50, shift: [0, 0.2], blur: 0.2, focus: 5.6, shade: [0, 0, 0.85] },
    light: { pool: 16, spread: 2, key: [-2.4, 2.6, 2, 16], shine: 0.8, turn: 20, tubes: [1, 1, 1, 1], dawn: 0.05, others: 0.4, exposure: 1.4, gloss: 1, night: 1, step: 0.1 },
  },
  {
    // Entrenamiento personalizado. Two plates, shoulder to shoulder.
    wide: { look: [0.78, 1.25, 0], around: 47, above: 9, distance: 1.75, lens: 27, shift: [0.25, 0], blur: 1.5, shade: [0.6, 0, 0] },
    tall: { look: [0.76, 1.25, 0], around: 47, above: 9, distance: 2.1, lens: 33, shift: [0.02, 0.24], blur: 1.5, shade: [0, 0, 0.9] },
    light: { pool: 20, spread: 1.8, key: [2.2, 2.2, -1.2, 34], shine: 1, turn: 60, tubes: [0.3, 0.3, 0.3, 0.3], dawn: 0.02, others: 0.12, exposure: 1.25, gloss: 0.8, night: 0.6, step: 0 },
  },
  {
    // Disciplina. Straight down the axis: the plate as a clock face.
    wide: { look: [0.8, 1.28, 0], around: 90, above: 0, distance: 1.95, lens: 15.5, shift: [0.22, 0], blur: 1.2, focus: 1.85, shade: [0.3, 0, 0] },
    tall: { look: [0.8, 1.28, 0], around: 90, above: 0, distance: 1.95, lens: 30, shift: [0, 0.22], blur: 1.2, focus: 1.85, shade: [0, 0, 0.8] },
    light: { pool: 12, spread: 1.7, key: [2.3, 2.35, 0.75, 30], shine: 0.7, turn: 90, tubes: [0, 0, 0, 0], dawn: 0, others: 0, exposure: 1.15, gloss: 0.5, night: 0.3, step: 0 },
  },
  {
    // Comunidad. From above: every bar has its own light.
    wide: { look: [0.3, 0.4, -2.6], around: -18, above: 52, distance: 9.4, lens: 40, shift: [0.12, 0], blur: 0, shade: [0.75, 0, 0] },
    tall: { look: [0, 0.4, -2.4], around: -14, above: 56, distance: 11.5, lens: 50, shift: [0, 0.16], blur: 0, shade: [0, 0, 0.7] },
    light: { pool: 17, spread: 1.75, key: [0, 3, 2, 0], shine: 0.5, turn: 0, tubes: [0, 0, 0, 0], dawn: 0, others: 1, exposure: 1.2, gloss: 0.4, night: 0, step: 0 },
  },
  {
    // Nutrición y suplementos. The small plates, close.
    wide: { look: [-0.9, 1.29, 0], around: -52, above: 21, distance: 1.05, lens: 27, shift: [-0.265, 0], blur: 2.2, shade: [0, 0.75, 0] },
    tall: { look: [-0.9, 1.29, 0], around: -52, above: 21, distance: 1.2, lens: 33, shift: [0, 0.25], blur: 2.2, shade: [0, 0, 0.92] },
    light: { pool: 18, spread: 1.7, key: [-2.1, 2.2, -1.1, 30], shine: 1, turn: -40, tubes: [0.15, 0.15, 0.15, 0.15], dawn: 0, others: 0, exposure: 1.2, gloss: 0.5, night: 0.4, step: 0 },
  },
  {
    // Precios. The bar from the side: every plate is a step down, and the sleeve points at the words.
    wide: { look: [-0.876, 1.28, 0], around: -3, above: 1, distance: 1.28, lens: 27, shift: [0.27, 0.01], blur: 1.5, shade: [0.45, 0, 0] },
    tall: { look: [-0.895, 1.28, 0], around: -3, above: 1, distance: 1.7, lens: 38, shift: [0, 0.225], blur: 1.5, shade: [0, 0, 0.9] },
    light: { pool: 32, spread: 1.7, key: [-1.1, 2.95, 0.1, 13], shine: 1.3, turn: 90, tubes: [0, 0, 0, 0], dawn: 0, others: 0, exposure: 1.2, gloss: 0.5, night: 0.4, step: 0 },
  },
  {
    // Visítanos. Before sunrise, looking out through the fence.
    wide: { look: [0.9, 1.5, -3], around: 13, above: 1, distance: 7.4, lens: 36, shift: [0.29, 0.02], blur: 0.5, focus: 4.4, shade: [0.88, 0, 0.1] },
    tall: { look: [0.5, 1.5, -3], around: 10, above: 1, distance: 7.6, lens: 46, shift: [0, 0.3], blur: 0.5, focus: 4.6, shade: [0, 0, 0.92] },
    light: { pool: 4, spread: 1.7, key: [2, 2.6, 2, 0], shine: 0.35, turn: 180, tubes: [0.12, 0.12, 0.12, 0.12], dawn: 1, others: 0.06, exposure: 1.2, gloss: 1.2, night: 0.6, step: 0 },
  },
  {
    // Empieza. The first frame again, loaded, with nobody under it.
    wide: { look: [0, 1.06, 0], around: 0, above: -2, distance: 4.5, lens: 30, shift: [0, 0], blur: 1.1, shade: [0, 0, 0] },
    tall: { look: [0, 1.28, 0], around: 0, above: -3, distance: 5.2, lens: 44, shift: [0, 0.115], blur: 1.1, shade: [0, 0, 0.6] },
    light: { pool: 34, spread: 1.5, key: [0, 2.9, 2.8, 18], shine: 1, turn: 0, tubes: [0.6, 0.6, 0.6, 0.6], dawn: 0.05, others: 0, exposure: 1.1, gloss: 1, night: 0.6, step: 0.35 },
  },
];
