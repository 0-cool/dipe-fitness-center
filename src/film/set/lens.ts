import {
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  RedFormat,
  RGFormat,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from "three";
import { Pass } from "./pass";

const LEVELS = 5;

export type Look = {
  focus: number;
  /** Strength of the blur away from the focus plane. */
  blur: number;
  exposure: number;
  /** 0 is black, 1 is the finished picture. */
  fade: number;
  /** Graduated filter that darkens the left, right and bottom, where the words go. */
  shade: readonly [number, number, number];
};

/**
 * Buffers for one resolution. The film is black and white, so each pixel is one
 * number, plus a second where the blur amount travels with it: a quarter to a
 * half of the memory traffic of a colour picture.
 */
function createBuffers(samples: number) {
  const target = (format: typeof RedFormat | typeof RGFormat, depth = false) =>
    new WebGLRenderTarget(8, 8, {
      format,
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: depth,
      samples: depth ? samples : 0,
      ...(depth && { depthTexture: new DepthTexture(8, 8, UnsignedIntType) }),
    });
  const frame = target(RedFormat, true);
  const half = target(RGFormat);
  const bokeh = target(RGFormat);
  const discs = target(RGFormat);
  const down = Array.from({ length: LEVELS }, () => target(RedFormat));
  const up = Array.from({ length: LEVELS - 1 }, () => target(RedFormat));
  return {
    frame,
    half,
    bokeh,
    discs,
    down,
    up,
    setSize(w: number, h: number) {
      const hw = Math.max(2, w >> 1);
      const hh = Math.max(2, h >> 1);
      frame.setSize(w, h);
      [half, bokeh, discs].forEach((t) => t.setSize(hw, hh));
      down.forEach((t, i) => t.setSize(Math.max(2, hw >> (i + 1)), Math.max(2, hh >> (i + 1))));
      up.forEach((t, i) => t.setSize(down[i].width, down[i].height));
    },
    dispose() {
      [frame, half, bokeh, discs, ...down, ...up].forEach((t) => t.dispose());
      frame.depthTexture?.dispose();
    },
  };
}

/**
 * The camera's glass and film stock: depth of field, a little glow around the
 * lights, a black-and-white response curve, and grain that also hides banding.
 *
 * It keeps two sets of buffers. Moving frames are drawn smaller, to be quick;
 * the frame a scene rests on is drawn once, at full size. Grain is always laid
 * on at full size, so the picture never looks enlarged.
 */
export function createLens(renderer: WebGLRenderer, quality: { samples: number; bokeh: number }) {
  const moving = createBuffers(Math.min(2, quality.samples));
  const resting = createBuffers(quality.samples);
  const texel = () => ({ value: new Vector2() });

  /*
   * Half-size picture with each pixel's blur amount kept in alpha. Where a sharp
   * edge crosses the pixel, the nearest thing wins, so bright steel never smears
   * into the blurred background behind it.
   */
  const prepare = new Pass(
    `uniform sampler2D tFrame, tDepth; uniform vec2 uTexel; uniform float uNear, uFar, uFocus, uBlur; varying vec2 vUv;
     void main() {
       vec4 z; vec4 s;
       for (int i = 0; i < 4; i++) {
         vec2 uv = vUv + vec2(i == 0 || i == 2 ? -.5 : .5, i < 2 ? -.5 : .5) * uTexel;
         z[i] = uNear * uFar / (uFar - texture2D(tDepth, uv).r * (uFar - uNear));
         s[i] = min(texture2D(tFrame, uv).r, 24.);
       }
       float near = min(min(z.x, z.y), min(z.z, z.w));
       vec4 w = mix(vec4(.0001), vec4(1.), lessThan(z, vec4(near * 1.04))) / (1. + s);
       gl_FragColor = vec4(dot(s, w) / dot(w, vec4(1.)), clamp((near - uFocus) / near * uBlur, -1., 1.), 0., 1.);
     }`,
    {
      tFrame: { value: null },
      tDepth: { value: null },
      uTexel: texel(),
      uNear: { value: 0.1 },
      uFar: { value: 50 },
      uFocus: { value: 1 },
      uBlur: { value: 0 },
    },
  );

  const defocusWith = (taps: number) =>
    new Pass(
      `uniform sampler2D tHalf; uniform vec2 uTexel; uniform float uRadius; varying vec2 vUv;
       void main() {
         vec2 here = texture2D(tHalf, vUv).rg;
         float cover = abs(here.g);
         // Bright samples count for less, so blurred lamps keep a clean edge.
         float weight = 1. / (1. + here.r);
         float sum = here.r * weight;
         for (int i = 1; i <= TAPS; i++) {
           float r = sqrt((float(i) - .5) / float(TAPS));
           float a = float(i) * 2.39996;
           vec2 s = texture2D(tHalf, vUv + vec2(cos(a), sin(a)) * r * uRadius * uTexel).rg;
           float reach = s.g < 0. ? -s.g : min(s.g, max(here.g, 0.) + .04);
           float near = smoothstep(r - .1, r + .05, reach);
           float w = near / (1. + s.r);
           sum += s.r * w; weight += w;
           cover = max(cover, s.g < 0. ? -s.g * near : 0.);
         }
         gl_FragColor = vec4(sum / weight, clamp(cover, 0., 1.), 0., 1.);
       }`,
      { tHalf: { value: null }, uTexel: texel(), uRadius: { value: 12 } },
      { TAPS: taps },
    );
  const defocusMoving = defocusWith(Math.min(16, quality.bokeh));
  const defocusResting = defocusWith(quality.bokeh);

  /* Closes the gaps between samples so highlights read as discs, not dots. */
  const fill = new Pass(
    `uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;
     vec2 at(vec2 o) { return texture2D(tMap, vUv + o * uTexel).rg; }
     void main() {
       vec2 here = at(vec2(0.));
       float s = 1.6 * here.g;
       vec2 c = here * .25;
       c += (at(vec2(-s, -s)) + at(vec2(s, -s)) + at(vec2(-s, s)) + at(vec2(s, s))) * .125;
       c += (at(vec2(-1.7 * s, 0.)) + at(vec2(1.7 * s, 0.)) + at(vec2(0., -1.7 * s)) + at(vec2(0., 1.7 * s))) * .0625;
       gl_FragColor = vec4(c, 0., 1.);
     }`,
    { tMap: { value: null }, uTexel: texel() },
  );

  const shrink = new Pass(
    `uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;
     float at(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uTexel).r; }
     void main() {
       float c = at(0., 0.) * .25;
       c += (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .125;
       c += (at(-2., 0.) + at(2., 0.) + at(0., -2.) + at(0., 2.)) * .0625;
       gl_FragColor = vec4(c, 0., 0., 1.);
     }`,
    { tMap: { value: null }, uTexel: texel() },
  );

  const grow = new Pass(
    `uniform sampler2D tMap, tAdd; uniform vec2 uTexel; varying vec2 vUv;
     float at(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uTexel).r; }
     void main() {
       float c = at(0., 0.) * .25 + (at(-1., 0.) + at(1., 0.) + at(0., -1.) + at(0., 1.)) * .125 + (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .0625;
       gl_FragColor = vec4(texture2D(tAdd, vUv).r + c * .92, 0., 0., 1.);
     }`,
    { tMap: { value: null }, tAdd: { value: null }, uTexel: texel() },
  );

  const develop = new Pass(
    `uniform sampler2D tFrame, tBokeh, tGlow; uniform vec2 uSize; uniform float uExposure, uFade, uBokeh; uniform vec3 uShade; varying vec2 vUv;
     float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
     void main() {
       float c = texture2D(tFrame, vUv).r;
       vec2 soft = texture2D(tBokeh, vUv).rg;
       c = mix(c, soft.r, uBokeh * smoothstep(.05, .3, soft.g));
       c += texture2D(tGlow, vUv).r * .034;
       vec2 q = (vUv - .5) * vec2(min(uSize.x / uSize.y, 1.8), 1.);
       float x = c * uExposure * (1. - .42 * smoothstep(.3, 1.15, length(q)));
       vec3 side = vec3(1. - smoothstep(.16, .66, vUv.x), smoothstep(.34, .84, vUv.x), 1. - smoothstep(.2, .72, vUv.y));
       vec3 dim = 1. - uShade * side;
       x *= dim.x * dim.y * dim.z;
       x = x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14);
       x = pow(clamp(x, 0., 1.), 1. / 2.2);
       // Header and controls sit on these two edges in every scene.
       x *= (1. - .62 * smoothstep(.83, .97, vUv.y)) * (1. - .5 * smoothstep(.2, .04, vUv.y));
       float g = hash12(gl_FragCoord.xy + 17.) + hash12(gl_FragCoord.xy + 71.) - 1.;
       x += g * mix(.016, .034, smoothstep(0., .5, x)) * (1. - .5 * x);
       gl_FragColor = vec4(vec3(x * uFade), 1.);
     }`,
    {
      tFrame: { value: null },
      tBokeh: { value: null },
      tGlow: { value: null },
      uSize: { value: new Vector2(1, 1) },
      uExposure: { value: 1 },
      uFade: { value: 1 },
      uBokeh: { value: 0 },
      uShade: { value: new Vector3() },
    },
  );

  return {
    /** Size of the picture on screen, and the share of it that moving frames are drawn at. */
    setSize(w: number, h: number, motion: number) {
      resting.setSize(w, h);
      moving.setSize(Math.max(16, Math.round(w * motion)), Math.max(16, Math.round(h * motion)));
      develop.uniforms.uSize.value.set(w, h);
    },

    /** Pixel height of the frame about to be shot. */
    height: (atRest: boolean) => (atRest ? resting : moving).frame.height,

    shoot(scene: Scene, camera: PerspectiveCamera, look: Look, atRest: boolean) {
      const { frame, half, bokeh, discs, down, up } = atRest ? resting : moving;
      const defocus = atRest ? defocusResting : defocusMoving;
      const step = (t: WebGLRenderTarget) => [1 / t.width, 1 / t.height] as const;

      renderer.setRenderTarget(frame);
      renderer.clear();
      renderer.render(scene, camera);

      prepare.uniforms.tFrame.value = frame.texture;
      prepare.uniforms.tDepth.value = frame.depthTexture;
      prepare.uniforms.uTexel.value.set(...step(frame));
      prepare.uniforms.uNear.value = camera.near;
      prepare.uniforms.uFar.value = camera.far;
      prepare.uniforms.uFocus.value = look.focus;
      prepare.uniforms.uBlur.value = look.blur;
      prepare.render(renderer, half);

      const soft = look.blur > 0.01;
      if (soft) {
        defocus.uniforms.tHalf.value = half.texture;
        defocus.uniforms.uTexel.value.set(...step(half));
        defocus.uniforms.uRadius.value = half.height * 0.032;
        defocus.render(renderer, bokeh);
        fill.uniforms.tMap.value = bokeh.texture;
        fill.uniforms.uTexel.value.set(...step(half));
        fill.render(renderer, discs);
      }

      down.forEach((t, i) => {
        const from = i === 0 ? half : down[i - 1];
        shrink.uniforms.tMap.value = from.texture;
        shrink.uniforms.uTexel.value.set(...step(from));
        shrink.render(renderer, t);
      });
      for (let i = up.length - 1; i >= 0; i--) {
        const from = i === up.length - 1 ? down[LEVELS - 1] : up[i + 1];
        grow.uniforms.tMap.value = from.texture;
        grow.uniforms.tAdd.value = down[i].texture;
        grow.uniforms.uTexel.value.set(...step(from));
        grow.render(renderer, up[i]);
      }

      develop.uniforms.tFrame.value = frame.texture;
      develop.uniforms.tBokeh.value = discs.texture;
      develop.uniforms.tGlow.value = up[0].texture;
      develop.uniforms.uExposure.value = look.exposure;
      develop.uniforms.uFade.value = look.fade;
      develop.uniforms.uBokeh.value = soft ? 1 : 0;
      develop.uniforms.uShade.value.set(...look.shade);
      develop.render(renderer, null);
    },

    dispose() {
      moving.dispose();
      resting.dispose();
      [prepare, defocusMoving, defocusResting, fill, shrink, grow, develop].forEach((p) => p.dispose());
    },
  };
}
