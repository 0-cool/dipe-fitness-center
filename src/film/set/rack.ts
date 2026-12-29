import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Path,
  Shape,
  type MeshStandardMaterial,
} from "three";
import { BAR } from "./barbell";
import type { Materials } from "./materials";
import { merge, press, turn } from "./shapes";

const UPRIGHT_X = 0.555;
const TUBE = 0.07;
const BACK = -0.088;

const box = (w: number, h: number, d: number, x: number, y: number, z: number): BufferGeometry =>
  new BoxGeometry(w, h, d).translate(x, y, z);

function uprightGeometry() {
  const height = 2.72;
  const shape = new Shape();
  shape.moveTo(-TUBE / 2, 0);
  shape.lineTo(TUBE / 2, 0);
  shape.lineTo(TUBE / 2, height);
  shape.lineTo(-TUBE / 2, height);
  shape.closePath();
  for (let y = 0.34; y < height - 0.12; y += 0.05) {
    const hole = new Path();
    hole.absarc(0, y, 0.0105, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return press(shape, TUBE, 0.004, 5);
}

function cupGeometry() {
  // Drawn from the side: -x is towards the lifter.
  const y = -BAR.shaft;
  const s = new Shape();
  s.moveTo(0.053, y - 0.05);
  s.lineTo(0.053, y + 0.075);
  s.lineTo(0.045, y + 0.075);
  s.lineTo(0.045, y - 0.0045);
  s.lineTo(-0.033, y - 0.0045);
  s.lineTo(-0.037, y + 0.022);
  s.lineTo(-0.0445, y + 0.022);
  s.lineTo(-0.042, y - 0.0125);
  s.lineTo(0.028, y - 0.0125);
  s.closePath();
  const pad = new Shape();
  pad.moveTo(0.045, y - 0.0045);
  pad.lineTo(0.045, y + 0.06);
  pad.lineTo(0.04, y + 0.06);
  pad.lineTo(0.034, y);
  pad.lineTo(-0.0335, y);
  pad.lineTo(-0.033, y - 0.0045);
  pad.closePath();
  return {
    steel: press(s, 0.05, 0.0015).rotateY(Math.PI / 2),
    pad: press(pad, 0.044, 0.0008).rotateY(Math.PI / 2),
  };
}

function boltGeometry() {
  return merge([
    new CylinderGeometry(0.0115, 0.0115, 0.008, 6).rotateX(Math.PI / 2),
    turn([[0.0062, 0], [0.0062, 0.011, 0.001], [0, 0.011]], 20).rotateY(-Math.PI / 2),
  ]);
}

/** The hero rack: uprights with real through-holes, cups, feet and bolts. */
export function createRack(mat: Materials) {
  const group = new Group();
  const add = (g: BufferGeometry, m: MeshStandardMaterial) => {
    const mesh = new Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  const upright = uprightGeometry();
  const cup = cupGeometry();
  const paint: BufferGeometry[] = [];
  const steel: BufferGeometry[] = [];
  const pads: BufferGeometry[] = [];
  const bolt = boltGeometry();
  const gusset = new Shape();
  gusset.moveTo(-0.13, 0);
  gusset.lineTo(0.13, 0);
  gusset.lineTo(0.036, 0.15);
  gusset.lineTo(-0.036, 0.15);
  gusset.closePath();
  const gussetPlate = press(gusset, 0.006, 0.001).rotateY(Math.PI / 2);

  for (const side of [1, -1]) {
    const x = UPRIGHT_X * side;
    paint.push(upright.clone().translate(x, 0.02, BACK));
    paint.push(press(rect(TUBE, TUBE), 1.25, 0.004).translate(x, 0.035, -0.06));
    paint.push(gussetPlate.clone().translate(x + side * (TUBE / 2 + 0.003), 0.07, BACK));
    paint.push(cup.steel.clone().translate(x, BAR.height, 0));
    pads.push(cup.pad.clone().translate(x, BAR.height, 0));
    for (const [y, z] of [[0.1, -0.05], [0.1, 0.05], [0.185, 0]] as const)
      steel.push(bolt.clone().rotateY((Math.PI / 2) * side).translate(x + side * (TUBE / 2 + 0.006), y, BACK + z));
    for (const y of [2.6, 2.68]) steel.push(bolt.clone().translate(x, y, BACK + TUBE / 2 + 0.006));
  }
  paint.push(press(rect(TUBE, TUBE), UPRIGHT_X * 2 - TUBE, 0.004).rotateY(Math.PI / 2).translate(0, 2.64, BACK));
  paint.push(press(rect(TUBE, TUBE), UPRIGHT_X * 2 - TUBE, 0.004).rotateY(Math.PI / 2).translate(0, 0.035, -0.62));
  for (const side of [1, -1]) paint.push(box(0.2, 0.12, 0.005, side * (UPRIGHT_X - 0.05), 2.64, BACK + TUBE / 2 + 0.0025));

  add(merge(paint), mat.paint);
  add(merge(steel), mat.steel);
  add(merge(pads), mat.liner);
  [upright, bolt, gussetPlate, cup.steel, cup.pad].forEach((g) => g.dispose());
  return group;
}

function rect(w: number, h: number) {
  const s = new Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.closePath();
  return s;
}

/** Where the other racks stand: everyone else's bar. */
export const STATIONS = [
  [-3.25, 0],
  [3.25, 0],
  [-3.25, -3],
  [0, -3],
  [3.25, -3],
  [-3.25, -6],
  [0, -6],
  [3.25, -6],
] as const;

/** Eight more loaded racks in three draw calls. */
export function createStations(mat: Materials) {
  const { height, shaft, sleeve, end, collar, inner } = BAR;
  const steel = merge([
    new CylinderGeometry(shaft, shaft, inner * 2, 14).rotateZ(Math.PI / 2).translate(0, height, 0),
    ...[1, -1].flatMap((s) => [
      new CylinderGeometry(sleeve, sleeve, end - collar, 20).rotateZ(Math.PI / 2).translate((s * (end + collar)) / 2, height, 0),
      new CylinderGeometry(0.0365, 0.0365, collar - inner, 24).rotateZ(Math.PI / 2).translate((s * (inner + collar)) / 2, height, 0),
    ]),
  ]);
  const disc = (x: number, r: number, t: number) =>
    turn([[0.026, -t * 0.32], [r - 0.032, -t * 0.32], [r - 0.024, -t / 2], [r - 0.004, -t / 2], [r, -t * 0.36], [r, t * 0.36], [r - 0.004, t / 2], [r - 0.024, t / 2], [r - 0.032, t * 0.32], [0.058, t * 0.32], [0.052, t / 2], [0.026, t / 2]], 32).translate(x, height, 0);
  const rubber = merge([1, -1].flatMap((s) => [disc(s * 0.709, 0.225, 0.046), disc(s * 0.757, 0.225, 0.046), disc(s * 0.8, 0.17, 0.038)]));
  const paint = merge([
    ...[1, -1].flatMap((s) => [
      box(TUBE, 2.72, TUBE, s * UPRIGHT_X, 1.38, BACK),
      box(TUBE, TUBE, 1.25, s * UPRIGHT_X, 0.035, -0.06),
      box(0.05, 0.03, 0.1, s * UPRIGHT_X, height - 0.03, 0),
    ]),
    box(UPRIGHT_X * 2, TUBE, TUBE, 0, 2.64, BACK),
    box(UPRIGHT_X * 2, TUBE, TUBE, 0, 0.035, -0.62),
  ]);
  const group = new Group();
  const at = new Matrix4();
  for (const [g, m] of [[steel, mat.farSteel], [rubber, mat.farRubber], [paint, mat.farPaint]] as const) {
    const mesh = new InstancedMesh(g, m, STATIONS.length);
    STATIONS.forEach(([x, z], i) => mesh.setMatrixAt(i, at.makeTranslation(x, 0, z)));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}
