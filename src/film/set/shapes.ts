import { BufferGeometry, ExtrudeGeometry, LatheGeometry, Path, Shape, Vector2 } from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

type Corner = readonly [radius: number, along: number, bevel?: number];

/** Turns a profile around the X axis. Corners take a small bevel so edges catch light. */
export function turn(corners: readonly Corner[], segments = 96): BufferGeometry {
  const pts: Vector2[] = [];
  const at = (i: number) => new Vector2(corners[i][0], corners[i][1]);
  corners.forEach(([r, x, bevel = 0], i) => {
    const p = new Vector2(r, x);
    if (!bevel || i === 0 || i === corners.length - 1) {
      pts.push(p);
      return;
    }
    const a = at(i - 1).sub(p);
    const b = at(i + 1).sub(p);
    const d = Math.min(bevel, a.length() * 0.45, b.length() * 0.45);
    a.setLength(d);
    b.setLength(d);
    pts.push(p.clone().addScaledVector(a, 1.4));
    for (let k = 0; k <= 3; k++) {
      const t = k / 3;
      pts.push(
        new Vector2(
          p.x + (1 - t) ** 2 * a.x + t * t * b.x,
          p.y + (1 - t) ** 2 * a.y + t * t * b.y,
        ),
      );
    }
    pts.push(p.clone().addScaledVector(b, 1.4));
  });
  return new LatheGeometry(pts, segments).rotateZ(-Math.PI / 2);
}

/** Extrudes a shape drawn in the YZ plane along X, centred, with a soft edge. */
export function press(shape: Shape, thickness: number, bevel: number, curve = 40): BufferGeometry {
  const depth = thickness - bevel * 2;
  const flat = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: curve,
  });
  flat.translate(0, 0, -depth / 2);
  const geometry = toCreasedNormals(flat, 0.35);
  flat.dispose();
  return geometry;
}

/** A curved hand-hold, as cut into tri-grip plates. */
export function gripHole(radius: number, half: number, spread: number, centre: number): Path {
  const hole = new Path();
  const outer = radius + half;
  const inner = radius - half;
  hole.absarc(0, 0, outer, centre - spread, centre + spread, false);
  const end = centre + spread;
  hole.absarc(Math.cos(end) * radius, Math.sin(end) * radius, half, end, end + Math.PI, false);
  hole.absarc(0, 0, inner, centre + spread, centre - spread, true);
  const start = centre - spread;
  hole.absarc(Math.cos(start) * radius, Math.sin(start) * radius, half, start + Math.PI, start + Math.PI * 2, false);
  return hole;
}

export function circle(radius: number): Shape {
  const shape = new Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  return shape;
}

export function roundedRect(w: number, h: number, r: number, x = 0, y = 0): Shape {
  const s = new Shape();
  const l = x - w / 2;
  const b = y - h / 2;
  s.moveTo(l + r, b);
  s.lineTo(l + w - r, b);
  s.absarc(l + w - r, b + r, r, -Math.PI / 2, 0, false);
  s.lineTo(l + w, b + h - r);
  s.absarc(l + w - r, b + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(l + r, b + h);
  s.absarc(l + r, b + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(l, b + r);
  s.absarc(l + r, b + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const plain = parts.map((g) => {
    const flat = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(flat.attributes))
      if (!["position", "normal", "uv"].includes(name)) flat.deleteAttribute(name);
    flat.clearGroups();
    return flat;
  });
  const merged = mergeGeometries(plain, false);
  if (!merged) throw new Error("Film set: geometries could not be merged");
  parts.forEach((g) => g.dispose());
  plain.forEach((g) => g.dispose());
  return merged;
}
