/**
 * The load on the bar, per side, in the order it goes on. `scene` is the scene
 * at rest once the plate is seated. The bar weighs 45 lb; the last scene, 405.
 */
export const LOAD = [
  { lb: 45, scene: 1 },
  { lb: 45, scene: 2 },
  { lb: 45, scene: 3 },
  { lb: 25, scene: 4 },
  { lb: 10, scene: 4 },
  { lb: 5, scene: 5 },
  { lb: 2.5, scene: 6 },
  { lb: 2.5, scene: 7, clamp: true },
] as const;

const BAR_LB = 45;

/** The moment in a cut when its plate hits the ones already on the bar. */
export const LAND = 0.8;

export const poundsAt = (scene: number) =>
  LOAD.reduce((total, item) => total + (item.scene <= scene ? item.lb * 2 : 0), BAR_LB);

/**
 * Headlines carry the weight on the bar: light type on an empty bar, the
 * heaviest and widest the font has at 405 lb.
 */
export const typeLoad = (scene: number) => {
  const share = ((poundsAt(scene) - BAR_LB) / 360) ** 0.6;
  return { weight: Math.round(300 + 600 * share), width: Math.round(110 + 15 * share) };
};
