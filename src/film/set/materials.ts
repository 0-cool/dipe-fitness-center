import {
  FrontSide,
  MeshStandardMaterial,
  ShaderChunk,
  Vector2,
  Vector4,
  type MeshStandardMaterialParameters,
  type Texture,
} from "three";
import type { Textures } from "./textures";

/** Overhead lights: x, z, radius on the floor, level. The first is the hero rack. */
export const POOLS = 9;

export type SharedUniforms = {
  uPools: { value: Vector4[] };
  uTubes: { value: Vector4 };
  /** How far along the bar the opening light has travelled, in metres. */
  uSweep: { value: number };
};

/** Past everything: the sweep is over and the bar is lit from end to end. */
export const SWEPT = 99;

export const createShared = (): SharedUniforms => ({
  uPools: { value: Array.from({ length: POOLS }, () => new Vector4(0, 0, 1, 0)) },
  uTubes: { value: new Vector4() },
  uSweep: { value: SWEPT },
});

const POOL_GLSL = /* glsl */ `
uniform vec4 uPools[${POOLS}];
float overhead(vec3 p) {
  float cone = clamp((3.35 - p.y) / 3.35, .12, 1.);
  float sum = 0.;
  for (int i = 0; i < ${POOLS}; i++) {
    float d = length(p.xz - uPools[i].xy) / (uPools[i].z * cone);
    float k = clamp(1. - d, 0., 1.);
    sum += uPools[i].w * k * k * (3. - 2. * k);
  }
  return sum;
}
`;

const WORLD = "( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz";
const SHADE = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";

/** Skips shadows and shading for a light that does not reach the pixel. Most pixels, most of the time. */
const onlyWhereLit = (chunk: string, afterInfo: string) => {
  const from = chunk.indexOf(afterInfo) + afterInfo.length;
  const to = chunk.indexOf(SHADE, from) + SHADE.length;
  if (from < afterInfo.length || to < SHADE.length) throw new Error(`three.js changed its light shader: "${afterInfo}" not found`);
  return `${chunk.slice(0, from)}\nif ( directLight.color.r > 0.0004 ) {${chunk.slice(from, to)}\n}${chunk.slice(to)}`;
};

const DIRECTIONAL = "getDirectionalLightInfo( directionalLight, directLight );";
const MASK = `if ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= overhead( ${WORLD} );`;

/**
 * One straight-down light stands in for every lamp in the gym. Its colour is
 * masked by the pools, so nine racks cost the same as one.
 */
export const lightsWithPools = onlyWhereLit(
  onlyWhereLit(
    ShaderChunk.lights_fragment_begin.replace(DIRECTIONAL, `${DIRECTIONAL}\n${MASK}`),
    "getSpotLightInfo( spotLight, geometryPosition, directLight );",
  ),
  MASK,
);

export type Patch = { key: string; pars?: string; output?: string; uniforms?: Record<string, { value: unknown }> };

export const underPools = <T extends MeshStandardMaterial>(material: T, shared: SharedUniforms, patch?: Patch) => {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, patch?.uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${POOL_GLSL}\n${patch?.pars ?? ""}`)
      .replace("#include <lights_fragment_begin>", lightsWithPools);
    if (patch?.output)
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `${patch.output.replaceAll("WORLD", WORLD)}\n#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `pools:${patch?.key ?? ""}`;
  return material;
};

/** On load, a light runs along the bar once and leaves it lit behind. */
const SWEEP: Patch = {
  key: "sweep",
  pars: "uniform float uSweep;",
  output: `
    {
      float ahead = WORLD.x - uSweep;
      outgoingLight *= smoothstep( .12, - .28, ahead ) * ( 1. + 7. * exp( - ahead * ahead * 60. ) );
    }`,
};

export type Materials = ReturnType<typeof createMaterials>;

export function createMaterials(tex: Textures, env: Texture, shared: SharedUniforms) {
  const all: MeshStandardMaterial[] = [];
  const make = (p: MeshStandardMaterialParameters, patch?: Patch) => {
    const m = underPools(new MeshStandardMaterial({ envMap: env, side: FrontSide, ...p }), shared, patch);
    all.push(m);
    return m;
  };
  const steel = make({ color: 0xc4c4c4, metalness: 1, roughness: 0.24 }, SWEEP);
  const knurled = make({ color: 0xb4b4b4, metalness: 1, roughness: 0.34, normalMap: tex.knurl }, SWEEP);
  const sleeve = make({ color: 0xcfcfcf, metalness: 1, roughness: 0.2, normalMap: tex.turned, normalScale: new Vector2(0.5, 0.5) }, SWEEP);
  const rubber = make({ color: 0x1a1a1a, roughness: 0.6, normalMap: tex.rubber(18, 2), normalScale: new Vector2(0.34, 0.34) });
  const paint = make({ color: 0x161616, metalness: 0.35, roughness: 0.4, normalMap: tex.rubber(11, 11), normalScale: new Vector2(0.14, 0.14) }, SWEEP);
  const liner = make({ color: 0xbababa, roughness: 0.55 }, SWEEP);

  /* The other racks share one set, so they can sink into the dark together. */
  const farSteel = make({ color: 0xb8b8b8, metalness: 1, roughness: 0.32 });
  const farRubber = make({ color: 0x1a1a1a, roughness: 0.62 });
  const farPaint = make({ color: 0x161616, metalness: 0.35, roughness: 0.45 });

  return {
    steel,
    knurled,
    sleeve,
    rubber,
    paint,
    liner,
    farSteel,
    farRubber,
    farPaint,
    hero: [steel, knurled, sleeve, rubber, paint, liner],
    far: [farSteel, farRubber, farPaint],
    make,
    dispose: () => all.forEach((m) => m.dispose()),
  };
}
