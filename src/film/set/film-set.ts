import {
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  NoToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SpotLight,
  Vector3,
  WebGLRenderer,
} from "three";
import { beat, clamp01, lerp, playCurveInverse, rad, smooth, Track } from "../timeline";
import { BAR, createBarbell } from "./barbell";
import { createDust } from "./dust";
import { createLens } from "./lens";
import { createMaterials, createShared, SWEPT } from "./materials";
import { createRack, createStations, STATIONS } from "./rack";
import { createRoom } from "./room";
import { SHOTS } from "./shots";
import { createTextures } from "./textures";

/** high: a real graphics card. medium: graphics built into the processor. low: phones. */
export type Quality = "high" | "medium" | "low";

const SETTINGS: Record<Quality, { samples: number; bokeh: number; mirror: number; lampShadow: number; sunShadow: number; textures: "full" | "half" }> = {
  high: { samples: 4, bokeh: 36, mirror: 0.5, lampShadow: 3072, sunShadow: 2048, textures: "full" },
  medium: { samples: 2, bokeh: 20, mirror: 0.36, lampShadow: 2048, sunShadow: 1024, textures: "full" },
  low: { samples: 2, bokeh: 18, mirror: 0.36, lampShadow: 2048, sunShadow: 1024, textures: "half" },
};

export type View = {
  opening: number;
  swayX: number;
  swayY: number;
  cutSeconds: number;
  /** The last frame before the film stands still: worth drawing at full quality. */
  atRest: boolean;
};

export type FilmSet = {
  /** `motion` is the share of full resolution used while something moves. */
  resize(width: number, height: number, pixelRatio: number, motion: number): void;
  /** Draws one frame. `opening` runs 0 to 1 once, when the page first loads. */
  render(playhead: number, view: View): void;
  dispose(): void;
};

/** When each long lamp catches, left to right, as a share of the first cut. */
const STRIKE = [0.32, 0.2, 0.4, 0.5];

/** A dark studio with a few softboxes: this is what the steel reflects. */
function studio() {
  const scene = new Scene();
  const parts: (Mesh<BoxGeometry, MeshBasicMaterial> | Mesh<PlaneGeometry, MeshBasicMaterial>)[] = [];
  const room = new Mesh(new BoxGeometry(20, 12, 20), new MeshBasicMaterial({ color: new Color().setScalar(0.012), side: BackSide }));
  parts.push(room);
  const panel = (w: number, h: number, level: number, x: number, y: number, z: number) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color().setScalar(level) }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    parts.push(m);
  };
  panel(9, 0.7, 13, 0, 5, 1.6);
  panel(0.5, 6, 5, -7, 1.4, 3.5);
  panel(0.35, 5, 7, 7, 1.6, -2.5);
  panel(7, 0.4, 3, 0, 1.2, -8);
  panel(3.4, 2.4, 0.5, 4, 1, 8);
  panel(12, 3.2, 0.22, 0, 1.4, 9);
  parts.forEach((p) => scene.add(p));
  return {
    scene,
    dispose: () =>
      parts.forEach((p) => {
        p.geometry.dispose();
        p.material.dispose();
      }),
  };
}

const framing = (kind: "wide" | "tall") =>
  new Track(SHOTS.map(({ [kind]: f }) => [...f.look, rad(f.around), rad(f.above), f.distance, f.lens, ...f.shift, f.blur, f.focus ?? f.distance, ...f.shade]));

/** Lets the browser paint and answer input between heavy steps. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Refuses software rendering: the still frames look better than a slideshow. */
const CONTEXT: WebGLContextAttributes = {
  antialias: false,
  alpha: false,
  stencil: false,
  depth: false,
  powerPreference: "high-performance",
  failIfMajorPerformanceCaveat: true,
};

export async function createFilmSet(canvas: HTMLCanvasElement, options: { quality: Quality; fontFamily: string }): Promise<FilmSet> {
  const settings = SETTINGS[options.quality];
  const context = canvas.getContext("webgl2", CONTEXT);
  if (!context) throw new Error("WebGL 2 with hardware acceleration is not available");
  const renderer = new WebGLRenderer({ canvas, context, ...CONTEXT });
  renderer.autoClear = false;
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x000000, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const shared = createShared();
  await breathe();
  const textures = await createTextures(renderer, options.fontFamily, settings.textures === "full", breathe);
  await breathe();
  const pmrem = new PMREMGenerator(renderer);
  const light = studio();
  const env = pmrem.fromScene(light.scene, 0.012, 0.1, 40);
  light.dispose();
  pmrem.dispose();

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.12, 60);
  await breathe();
  const materials = createMaterials(textures, env.texture, shared);
  const room = createRoom(textures, env.texture, shared);
  await breathe();
  const barbell = createBarbell(textures, materials);
  await breathe();
  const rack = createRack(materials);
  const stations = createStations(materials);
  const dust = createDust(textures, shared, barbell.impacts);
  const hero = new Group();
  hero.add(barbell.group, rack);
  scene.add(room.group, hero, stations, dust.points);
  // Nearest things first: whatever they cover is then never shaded.
  const order = (object: Object3D, n: number) => object.traverse((o) => (o.renderOrder = n));
  order(barbell.group, -3);
  order(rack, -2);
  order(stations, -1);

  /* Light 0: every lamp overhead. Light 1: the sky before sunrise. */
  const lamps = new DirectionalLight(0xffffff, 1);
  lamps.position.set(0, 9, 0.001);
  lamps.target.position.set(0, 0, 0);
  const sun = new DirectionalLight(0xffffff, 0);
  sun.position.set(3.4, 4.4, -14);
  sun.target.position.set(0, 0.4, -1.5);
  const key = new SpotLight(0xffffff, 0, 9, rad(24), 0.8, 2);
  key.target.position.set(0, BAR.height, 0);
  const shadow = (l: DirectionalLight | SpotLight, size: number, bias: number, normalBias: number) => {
    l.castShadow = true;
    l.shadow.mapSize.set(size, size);
    l.shadow.bias = bias;
    l.shadow.normalBias = normalBias;
    l.shadow.autoUpdate = false;
  };
  shadow(lamps, settings.lampShadow, -0.0006, 0.004);
  Object.assign(lamps.shadow.camera, { left: -4.6, right: 4.6, top: 7.4, bottom: -1.8, near: 5.7, far: 9.4 });
  lamps.shadow.camera.updateProjectionMatrix();
  lamps.shadow.radius = 5;
  shadow(sun, settings.sunShadow, -0.0008, 0.01);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 4, bottom: -4.5, near: 4, far: 22 });
  sun.shadow.camera.updateProjectionMatrix();
  shadow(key, 1024, -0.0008, 0.004);
  key.shadow.camera.near = 0.6;
  scene.add(lamps, lamps.target, sun, sun.target, key, key.target);

  const lens = createLens(renderer, settings);

  const wide = framing("wide");
  const tall = framing("tall");
  const lighting = new Track(
    SHOTS.map(({ light: l }) => [l.pool, l.spread, ...l.key, l.shine, rad(l.turn), ...l.tubes, l.dawn, l.others, l.exposure, l.gloss, l.night, l.step]),
  );
  const w: number[] = [];
  const t: number[] = [];
  const f: number[] = [];
  const L: number[] = [];
  const look = new Vector3();
  const seconds = barbell.impacts.map(() => -1);
  const tubes = [0, 0, 0, 0];
  let aspect = 1;
  let settledFor = -1;

  /** A lamp catching: two short stutters, then on. */
  const strike = (x: number) => (x <= 0 ? 0 : x < 0.16 ? 0.7 : x < 0.3 ? 0.06 : x < 0.42 ? 0.85 : x < 0.5 ? 0.25 : lerp(0.7, 1, smooth(beat(x, 0.5, 1))));

  const render: FilmSet["render"] = (playhead, { opening, swayX, swayY, cutSeconds, atRest }) => {
    const p = Math.min(SHOTS.length - 1, Math.max(0, playhead));
    const cut = Math.min(SHOTS.length - 2, Math.floor(p));
    const u = playCurveInverse(p - cut);
    const clock = cut + u;

    wide.sample(p, w);
    tall.sample(p, t);
    lighting.sample(p, L);
    const portrait = clamp01((1.3 - aspect) / 0.3);
    for (let i = 0; i < w.length; i++) f[i] = lerp(w[i], t[i], smooth(portrait));

    /* Camera */
    const [lx, ly, lz, around, above, distance, lensAngle, shiftX, shiftY, blur, focus, left, right, bottom] = f;
    const a = around + swayX * 0.035;
    const e = above + swayY * 0.022;
    look.set(lx, ly, lz);
    camera.position.set(
      lx + distance * Math.sin(a) * Math.cos(e),
      ly + distance * Math.sin(e),
      lz + distance * Math.cos(a) * Math.cos(e),
    );
    camera.fov = lensAngle;
    camera.aspect = aspect;
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] = -shiftX * 2;
    camera.projectionMatrix.elements[9] = -shiftY * 2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();

    /* Bar */
    barbell.load(p);
    barbell.impacts.forEach((hit, i) => (seconds[i] = (clock - (hit.scene - 1) - hit.at) * cutSeconds));

    /* Light */
    const [pool, spread, kx, ky, kz, keyLevel, shine, turn, t0, t1, t2, t3, dawn, others, exposure, gloss, night, step] = L;
    const open = smooth(clamp01(opening));
    shared.uPools.value[0].set(0, step, spread, pool * open);
    STATIONS.forEach(([x, z], i) => {
      // Lamps over the other racks come on one after another, nearest first.
      const order = i / STATIONS.length;
      const on = cut === 3 ? strike(beat(u, 0.3 + order * 0.42, 0.52 + order * 0.42)) : 1;
      shared.uPools.value[i + 1].set(x, z, 1.75, others * 14 * on);
    });
    // Leaving the first scene, the long lamps strike one by one instead of fading up.
    [t0, t1, t2, t3].forEach((level, i) => {
      tubes[i] = cut === 0 ? SHOTS[1].light.tubes[i] * strike(beat(u, STRIKE[i], STRIKE[i] + 0.3)) : level;
    });
    room.setTubes(tubes);
    room.setSky(dawn, night);
    room.setReflect(gloss);
    room.setRoof(camera.position.y < 3.4);
    lamps.intensity = 1;
    sun.intensity = dawn * 4;
    // Into the axial scene the key light goes once around the plate, like a hand around a clock.
    const lap = cut === 2 ? Math.PI * 2 * smooth(beat(u, 0.2, 1)) : 0;
    const ry = ky - BAR.height;
    key.position.set(kx, BAR.height + ry * Math.cos(lap) - kz * Math.sin(lap), ry * Math.sin(lap) + kz * Math.cos(lap));
    const reach = lerp(1.7, 0.6, smooth(portrait));
    shared.uSweep.value = opening < 1 ? lerp(-reach, reach, clamp01(opening)) : SWEPT;
    key.target.position.x = lerp(0, Math.sign(kx) * 0.8, clamp01(Math.abs(kx) / 1.5));
    key.intensity = keyLevel;

    for (const m of [...materials.hero, ...barbell.materials]) {
      m.envMapIntensity = shine;
      m.envMapRotation.y = turn;
    }
    for (const m of materials.far) m.envMapIntensity = shine * Math.min(1, others * 0.8 + dawn * 0.3);
    // Coming from the scene before, the camera starts among them. They stay out of its way until their lamps strike.
    stations.visible = (others > 0.004 || dawn > 0.02) && !(cut === 3 && u < 0.3);
    const height = lens.height(atRest);
    dust.set(seconds, 0.35 + keyLevel * 0.05, height / (2 * Math.tan(rad(lensAngle) / 2)), { focus, blur, disc: height * 0.045 });

    // Shadows only need redrawing while something is moving.
    if (settledFor !== p || opening < 1) {
      lamps.shadow.needsUpdate = true;
      key.shadow.needsUpdate = keyLevel > 0.01;
      sun.shadow.needsUpdate = dawn > 0.01;
    }
    settledFor = p;

    if (gloss > 0.01 && camera.position.y > 0.02) room.reflect(renderer, scene, camera);
    lens.shoot(scene, camera, { focus, blur, exposure, fade: clamp01(opening * 6), shade: [left, right, bottom] }, atRest);
  };

  const resize: FilmSet["resize"] = (width, h, pixelRatio, motion) => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, h, false);
    const pw = Math.floor(width * pixelRatio);
    const ph = Math.floor(h * pixelRatio);
    aspect = width / Math.max(1, h);
    lens.setSize(pw, ph, motion);
    room.setMirrorSize(pw * motion * settings.mirror, ph * motion * settings.mirror);
  };

  // Compile every shader and upload every plate now, unseen, so no cut stutters later.
  await breathe();
  barbell.load(SHOTS.length - 1);
  stations.visible = true;
  await renderer.compileAsync(scene, camera);
  resize(64, 36, 1, 0.5);
  for (const scenePosition of [1, 4, 7, SHOTS.length - 1]) {
    render(scenePosition, { opening: 0, swayX: 0, swayY: 0, cutSeconds: 1, atRest: scenePosition === 1 });
    await breathe();
  }

  return {
    resize,
    render,
    dispose() {
      lens.dispose();
      room.dispose();
      dust.dispose();
      materials.dispose();
      textures.dispose();
      env.dispose();
      scene.traverse((o) => o instanceof Mesh && o.geometry.dispose());
      renderer.dispose();
    },
  };
}
