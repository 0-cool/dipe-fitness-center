import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector4 } from "three";
import { seeded } from "../timeline";
import { BAR } from "./barbell";
import type { SharedUniforms } from "./materials";
import type { Textures } from "./textures";

const MOTES = 520;
const PER_IMPACT = 300;

/**
 * Chalk. Fine motes hang in the light, and each plate that lands throws up a
 * ring of it. Positions are solved from time since impact, so the cloud plays
 * backwards when the film does, and hangs frozen when a scene is at rest.
 */
export function createDust(tex: Textures, shared: SharedUniforms, impacts: { x: number; radius: number }[]) {
  const total = MOTES + PER_IMPACT * impacts.length;
  const seeds = new Float32Array(total * 4);
  const kinds = new Float32Array(total);
  const random = seeded(2026);
  for (let i = 0; i < total; i++) {
    seeds.set([random(), random(), random(), random()], i * 4);
    kinds[i] = i < MOTES ? -1 : Math.floor((i - MOTES) / PER_IMPACT);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(total * 3), 3));
  geometry.setAttribute("aSeed", new BufferAttribute(seeds, 4));
  geometry.setAttribute("aKind", new BufferAttribute(kinds, 1));

  const uniforms = {
    tMote: { value: tex.mote },
    uPools: shared.uPools,
    uScale: { value: 800 },
    uKey: { value: 0 },
    uFocus: { value: 1 },
    uBlur: { value: 0 },
    uDisc: { value: 20 },
    uImpacts: { value: impacts.map((i) => new Vector4(i.x, i.radius, -1, 0)) },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec4 aSeed; attribute float aKind;
      uniform vec4 uPools[9]; uniform vec4 uImpacts[${impacts.length}];
      uniform float uScale, uKey, uFocus, uBlur, uDisc;
      varying float vAlpha;
      void main() {
        vec3 p; float size; float a;
        if (aKind < 0.) {
          float turn = aSeed.x * 6.2832;
          float r = sqrt(aSeed.y) * 1.5;
          p = vec3(cos(turn) * r, .12 + aSeed.z * 2.9, sin(turn) * r);
          float cone = clamp((3.35 - p.y) / 3.35, .12, 1.);
          float k = clamp(1. - length(p.xz) / (uPools[0].z * cone), 0., 1.);
          a = min(uPools[0].w, 14.) * k * k * (.002 + .013 * aSeed.w * aSeed.w * aSeed.w) * smoothstep(.5, 1.6, length((viewMatrix * vec4(p, 1.)).xyz));
          size = mix(.0018, .0055, aSeed.w * aSeed.w);
        } else {
          vec4 hit = uImpacts[int(aKind)];
          float t = hit.z;
          float puff = step(fract(aSeed.x * 91.7), .34);
          float side = aSeed.w > .5 ? 1. : -1.;
          float turn = aSeed.x * 6.2832;
          float speed = mix(.2, 1.5, aSeed.y * aSeed.y) * mix(1., .62, puff);
          float gone = (1. - exp(-5.5 * max(t, 0.))) / 5.5;
          float r = hit.y * mix(.6, 1.02, sqrt(aSeed.z)) + speed * gone;
          float swirl = turn + (aSeed.y - .5) * gone * 2.2;
          float along = (fract(aSeed.w * 13.7) - .42) * .62 * gone * (1. + speed);
          p = vec3(side * (hit.x + along), ${BAR.height.toFixed(3)} + sin(swirl) * r - mix(.24, .07, puff) * t * t + .05 * gone, cos(swirl) * r);
          float life = t < 0. ? 0. : exp(-1.5 * t) * smoothstep(0., .04, t);
          float grit = fract(aSeed.z * 31.7);
          size = mix(mix(.0022, .0075, grit * grit), mix(.05, .15, grit) * (.5 + 3.4 * gone), puff);
          a = life * mix(mix(.12, .8, fract(aSeed.x * 57.3)), mix(.012, .05, aSeed.y), puff) * uKey;
        }
        vec4 mv = viewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        float px = size * uScale / max(-mv.z, .05);
        a *= smoothstep(.1, .5, -mv.z);
        // Out-of-focus specks are drawn already soft: the lens cannot blur a single pixel smoothly.
        float soft = clamp(abs(-mv.z - uFocus) / max(-mv.z, .05) * uBlur, 0., 1.) * uDisc;
        float spread = sqrt(px * px + soft * soft);
        a *= pow(px / spread, 1.25) * min(1., px * px);
        vAlpha = a;
        gl_PointSize = clamp(spread, 1., 420.);
        if (a <= .0004) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D tMote; varying float vAlpha;
      void main() { gl_FragColor = vec4(vec3(texture2D(tMote, gl_PointCoord).a * vAlpha), 1.); }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;

  return {
    points,
    /** Seconds since each plate landed; negative means it has not landed yet. */
    set(seconds: readonly number[], keyLevel: number, pixelsPerMetre: number, lens: { focus: number; blur: number; disc: number }) {
      seconds.forEach((t, i) => (uniforms.uImpacts.value[i].z = t));
      uniforms.uKey.value = keyLevel;
      uniforms.uScale.value = pixelsPerMetre;
      uniforms.uFocus.value = lens.focus;
      uniforms.uBlur.value = lens.blur;
      uniforms.uDisc.value = lens.disc;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
