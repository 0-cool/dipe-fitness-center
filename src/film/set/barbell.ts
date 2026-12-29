import {
  BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector2,
} from "three";
import { LAND, LOAD } from "../load";
import { beat, playCurveInverse, seeded } from "../timeline";
import type { Materials } from "./materials";
import { circle, gripHole, merge, press, roundedRect, turn } from "./shapes";
import type { Textures } from "./textures";

/** Real dimensions of an Olympic bar, in metres. */
export const BAR = { height: 1.28, shaft: 0.014, inner: 0.655, collar: 0.685, sleeve: 0.025, end: 1.105 } as const;

const SPEC = {
  45: { radius: 0.225, thick: 0.046 },
  25: { radius: 0.17, thick: 0.038 },
  10: { radius: 0.118, thick: 0.03 },
  5: { radius: 0.096, thick: 0.024 },
  2.5: { radius: 0.08, thick: 0.02 },
} as const;

type Lb = keyof typeof SPEC;

function shaftGeometry() {
  const { shaft, inner } = BAR;
  const round = Math.PI * 2 * shaft;
  const around = 40;
  const length = (from: number, to: number, knurl: boolean) => {
    const g = new CylinderGeometry(shaft, shaft, to - from, 72, 1, true);
    const uv = g.attributes.uv;
    const along = ((to - from) / round) * around;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (knurl ? around : 1), uv.getY(i) * (knurl ? along : 1));
    return g.rotateZ(-Math.PI / 2).translate((from + to) / 2, 0, 0);
  };
  const knurl: BufferGeometry[] = [length(-0.06, 0.06, true)];
  const plain: BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const span = (a: number, b: number, k: boolean) => length(Math.min(a * s, b * s), Math.max(a * s, b * s), k);
    knurl.push(span(0.21, 0.4, true), span(0.41, 0.635, true));
    plain.push(span(0.06, 0.21, false), span(0.4, 0.41, false), span(0.635, inner, false));
  }
  return { knurl: merge(knurl), plain: merge(plain) };
}

function collarGeometry() {
  const { inner, collar, shaft, sleeve } = BAR;
  return turn([
    [shaft, inner - 0.006],
    [0.021, inner - 0.006, 0.002],
    [0.021, inner, 0.001],
    [0.0365, inner, 0.003],
    [0.0365, collar, 0.003],
    [sleeve, collar],
  ]);
}

function capGeometry() {
  const { end, sleeve } = BAR;
  return turn([
    [sleeve, end - 0.02],
    [sleeve, end, 0.0025],
    [0.0185, end, 0.0008],
    [0.0178, end - 0.0035, 0.0008],
    [0.0165, end - 0.0035, 0.0006],
    [0.0165, end - 0.0012, 0.0006],
    [0.0065, end - 0.0012, 0.0008],
    [0.0055, end - 0.004, 0.0006],
    [0, end - 0.004],
  ]);
}

function sleeveGeometry() {
  const { collar, end, sleeve } = BAR;
  const g = new CylinderGeometry(sleeve, sleeve, end - 0.02 - collar, 96, 1, true);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 3);
  return g.rotateZ(-Math.PI / 2).translate((collar + end - 0.02) / 2, 0, 0);
}

/** Plates are pressed facing +Z, then turned to face along the bar. */
const outward = (g: BufferGeometry) => g.rotateY(Math.PI / 2);

function faceUv(g: BufferGeometry, radius: number) {
  const uv = g.attributes.uv;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const side = n.getZ(i) < -0.5 ? -1 : 1;
    const lid = Math.abs(n.getZ(i)) > 0.5;
    uv.setXY(i, lid ? (p.getX(i) * side) / (radius * 2) + 0.5 : 0.5, lid ? p.getY(i) / (radius * 2) + 0.5 : 0.98);
  }
  return g;
}

function plateGeometry(lb: Lb) {
  const { radius: R, thick: T } = SPEC[lb];
  const grips = lb === 45 || lb === 25;
  const bore = 0.0262;
  const insert = turn([[bore, -T / 2 - 0.0004], [bore + 0.007, -T / 2 - 0.0004, 0.001], [bore + 0.007, T / 2 + 0.0004, 0.001], [bore, T / 2 + 0.0004, 0.0008], [bore, 0]], 48);

  if (!grips) {
    const lip = Math.min(0.012, R * 0.13);
    const disc = circle(R - lip * 0.6);
    disc.holes.push(circle(bore + 0.004));
    return {
      face: outward(faceUv(press(disc, T * 0.72, 0.001, 24), R)),
      body: merge([
        turn([[R - lip, -T / 2, 0], [R, -T / 2, 0.005], [R, T / 2, 0.005], [R - lip, T / 2, 0.003], [R - lip - 0.003, T * 0.3]], 80),
        turn([[bore + 0.013, -T * 0.4], [bore + 0.013, T / 2 - 0.001, 0.003], [bore, T / 2 - 0.001]], 48),
      ]),
      insert,
    };
  }

  const web = 0.6 * T;
  const rim = lb === 45 ? 0.03 : 0.024;
  const shape = circle(R - rim * 0.7);
  shape.holes.push(circle(bore + 0.012));
  const mid = (R - rim + 0.062) / 2 + (lb === 45 ? 0.006 : 0.002);
  const half = lb === 45 ? 0.0205 : 0.0145;
  for (let i = 0; i < 3; i++) shape.holes.push(gripHole(mid, half, lb === 45 ? 0.4 : 0.36, Math.PI / 2 + (i * Math.PI * 2) / 3 + Math.PI));
  return {
    face: outward(faceUv(press(shape, web, 0.004, 18), R)),
    body: merge([
      turn(
        [
          [R - rim - 0.004, -web / 2],
          [R - rim + 0.004, -T / 2, 0.006],
          [R, -T / 2, 0.011],
          [R, T / 2, 0.011],
          [R - rim + 0.004, T / 2, 0.006],
          [R - rim - 0.004, web / 2],
        ],
        104,
      ),
      turn(
        [
          [bore + 0.034, -web / 2],
          [bore + 0.026, -T / 2, 0.005],
          [bore, -T / 2],
        ],
        48,
      ),
      turn(
        [
          [bore, T / 2],
          [bore + 0.026, T / 2, 0.005],
          [bore + 0.034, web / 2],
        ].reverse() as [number, number, number?][],
        48,
      ),
    ]),
    insert,
  };
}

function clampGeometry() {
  const ring = turn([[0.0256, -0.017], [0.041, -0.017, 0.004], [0.041, 0.017, 0.004], [0.0256, 0.017]], 96);
  const lever = press(roundedRect(0.03, 0.05, 0.006, 0, 0.05), 0.02, 0.003, 10);
  const grip = press(roundedRect(0.062, 0.016, 0.007, 0.016, 0.077), 0.024, 0.003, 10);
  return merge([ring, outward(lever), outward(grip)]);
}

export type Barbell = {
  group: Group;
  /** Places every plate for a playhead position. */
  load(p: number): void;
  /** Where along the bar, and when, each pair of plates lands. */
  impacts: { scene: number; at: number; x: number; radius: number }[];
  materials: MeshStandardMaterial[];
};

/** Plates set off early in the cut and stop dead against the ones already there. */
const LEAVE = 0.24;
const TRAVEL = 1.15;

export function createBarbell(tex: Textures, mat: Materials): Barbell {
  const group = new Group();
  group.position.y = BAR.height;
  const { knurl, plain } = shaftGeometry();
  const add = (g: BufferGeometry, m: MeshStandardMaterial | MeshBasicMaterial, x = 1, parent: Group = group, casts = true) => {
    const mesh = new Mesh(g, m);
    if (x < 0) mesh.rotation.y = Math.PI;
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(knurl, mat.knurled);
  add(plain, mat.steel);
  const collar = collarGeometry();
  const cap = capGeometry();
  const sleeve = sleeveGeometry();
  for (const side of [1, -1]) {
    add(collar, mat.steel, side);
    add(cap, mat.steel, side);
    add(sleeve, mat.sleeve, side);
  }

  const face = (lb: Lb) => {
    const { radius } = SPEC[lb];
    const size = { 45: 0.05, 25: 0.038, 10: 0.032, 5: 0.028, 2.5: 0.02 }[lb];
    const at = { 45: 0.124, 25: 0.092, 10: 0.068, 5: 0.055, 2.5: 0.0475 }[lb];
    const f = tex.plateFace(lb, radius, at, size, lb >= 25 ? 3 : 2);
    return mat.make({ map: f.color, roughnessMap: f.rough, normalMap: f.normal, normalScale: new Vector2(0.9, 0.9), roughness: 1 });
  };

  const parts = new Map<Lb, ReturnType<typeof plateGeometry> & { face: BufferGeometry; faceMat: MeshStandardMaterial }>();
  for (const { lb } of LOAD) if (!parts.has(lb)) parts.set(lb, { ...plateGeometry(lb), faceMat: face(lb) });
  const clamp = clampGeometry();
  // Plates cast shadows through a plain disc; the detailed ones would cost a pass each.
  const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const discs = new Map<Lb, BufferGeometry>();

  const turnOf = seeded(45);
  let x = BAR.collar;
  const loaded = LOAD.map((item, i) => {
    const thick = "clamp" in item ? 0.034 : SPEC[item.lb].thick;
    const rest = x + thick / 2 + 0.0008;
    x += thick + 0.0012;
    const pair = [1, -1].map((side) => {
      const holder = new Group();
      if (side < 0) holder.rotation.y = Math.PI;
      const spin = new Group();
      holder.add(spin);
      if ("clamp" in item) {
        add(clamp, mat.steel, 1, spin);
        spin.userData.turn = -0.5;
      } else {
        const g = parts.get(item.lb)!;
        const { radius, thick: t } = SPEC[item.lb];
        if (!discs.has(item.lb)) discs.set(item.lb, new CylinderGeometry(radius - 0.002, radius - 0.002, t * 0.9, 44).rotateZ(Math.PI / 2));
        add(g.face, g.faceMat, 1, spin, false);
        add(g.body, mat.rubber, 1, spin, false);
        add(g.insert, mat.steel, 1, spin, false);
        add(discs.get(item.lb)!, unseen, 1, spin);
        spin.userData.turn = item.lb === 45 ? [0.05, -0.02, 0.01][i] + (side < 0 ? 0.24 : 0) : turnOf() * 1.4 - 0.7;
      }
      group.add(holder);
      return { holder, spin, side };
    });
    return { ...item, rest, thick, pair };
  });

  const load = (p: number) => {
    for (const item of loaded) {
      const cut = item.scene - 1;
      const u = p >= item.scene ? 1 : p <= cut ? 0 : playCurveInverse(p - cut);
      const late = item.lb === 10 ? 0.1 : 0;
      const s = beat(u, LEAVE + late, LAND + late);
      const after = Math.max(0, (u - LAND - late) * 2.1);
      const recoil = s >= 1 && u < 1 ? 0.0035 * Math.exp(-after * 22) * Math.abs(Math.sin(after * 42)) : 0;
      const away = TRAVEL * (1 - s) ** 1.25;
      for (const { holder, spin, side } of item.pair) {
        holder.visible = s > 0;
        holder.position.x = side * (item.rest + away + recoil);
        spin.rotation.x = spin.userData.turn + away * 1.1;
      }
    }
  };

  return {
    group,
    load,
    impacts: loaded.map((l) => ({
      scene: l.scene,
      at: LAND + (l.lb === 10 ? 0.1 : 0),
      x: l.rest - l.thick / 2,
      radius: "clamp" in l ? 0.04 : SPEC[l.lb].radius,
    })),
    materials: [...parts.values()].map((v) => v.faceMat),
  };
}
