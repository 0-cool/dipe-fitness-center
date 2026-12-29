/**
 * Every surface in the set is drawn at start-up, so the film downloads no images.
 * Heights are painted on a canvas and turned into normal maps on the GPU.
 */
import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
  type Wrapping,
} from "three";
import { seeded } from "../timeline";
import { Pass } from "./pass";

/** Metres of floor, one tile of texture per metre; and ribs along the roof. */
const FLOOR_TILING = [12, 15.6] as const;
const ROOF_RIBS = 84;

type Ctx = CanvasRenderingContext2D;

const paint = (w: number, h: number, draw: (ctx: Ctx, w: number, h: number) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d", { willReadFrequently: true })!, w, h);
  return canvas;
};

const pixels = (w: number, h: number, value: (x: number, y: number) => number) =>
  paint(w, h, (ctx) => {
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = value(x, y) * 255;
        const i = (y * w + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
        image.data[i + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  });

/** Smooth noise that tiles. */
const tileNoise = (cells: number, seed: number) => {
  const random = seeded(seed);
  const grid = Array.from({ length: cells * cells }, random);
  const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
  return (u: number, v: number) => {
    const x = u * cells;
    const y = v * cells;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx;
    const low = at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx;
    return top * (1 - sy) + low * sy;
  };
};

const texture = (canvas: HTMLCanvasElement, wrap: Wrapping, anisotropy: number, color = false) => {
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = wrap;
  map.anisotropy = anisotropy;
  if (color) map.colorSpace = SRGBColorSpace;
  return map;
};

export type PlateFace = { color: Texture; rough: Texture; normal: Texture };
export type Textures = Awaited<ReturnType<typeof createTextures>>;

export async function createTextures(renderer: WebGLRenderer, fontFamily: string, high: boolean, breathe: () => Promise<void>) {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const targets: WebGLRenderTarget[] = [];
  const owned: Texture[] = [];

  const toNormal = new Pass(
    `uniform sampler2D tHeight; uniform vec2 uTexel; uniform float uDepth; varying vec2 vUv;
     float h(vec2 o) { return texture2D(tHeight, vUv + o * uTexel).r; }
     void main() {
       float dx = (h(vec2(1., 1.)) + 2. * h(vec2(1., 0.)) + h(vec2(1., -1.))) - (h(vec2(-1., 1.)) + 2. * h(vec2(-1., 0.)) + h(vec2(-1., -1.)));
       float dy = (h(vec2(1., 1.)) + 2. * h(vec2(0., 1.)) + h(vec2(-1., 1.))) - (h(vec2(1., -1.)) + 2. * h(vec2(0., -1.)) + h(vec2(-1., -1.)));
       gl_FragColor = vec4(normalize(vec3(-dx * uDepth, -dy * uDepth, 1.)) * .5 + .5, 1.);
     }`,
    { tHeight: { value: null }, uTexel: { value: [0, 0] }, uDepth: { value: 1 } },
  );

  /* Render-target textures cannot be cloned, so the tiling is fixed when each is made. */
  const normalFrom = (canvas: HTMLCanvasElement, depth: number, repeat: readonly [number, number] = [1, 1], wrap: Wrapping = RepeatWrapping) => {
    const height = texture(canvas, wrap, 1);
    height.generateMipmaps = false;
    height.minFilter = LinearFilter;
    const target = new WebGLRenderTarget(canvas.width, canvas.height, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: wrap,
      wrapT: wrap,
      anisotropy,
    });
    toNormal.uniforms.tHeight.value = height;
    toNormal.uniforms.uTexel.value = [1 / canvas.width, 1 / canvas.height];
    toNormal.uniforms.uDepth.value = depth;
    toNormal.render(renderer, target);
    height.dispose();
    target.texture.repeat.set(...repeat);
    targets.push(target);
    return target.texture;
  };

  const keep = <T extends Texture>(map: T) => {
    owned.push(map);
    return map;
  };

  /* Knurling: two sets of crossed grooves leave a field of small pyramids. */
  const ridge = (x: number) => Math.abs((((x % 1) + 1) % 1) - 0.5) * 2;
  const knurl = normalFrom(
    pixels(128, 128, (x, y) => {
      const u = x / 64;
      const v = y / 64;
      return Math.min(1, Math.min(ridge(u + v), ridge(u - v)) * 1.25);
    }),
    3.2,
  );

  /* Sleeve: fine turned rings along its length. */
  const turnedNoise = tileNoise(64, 5);
  const turned = normalFrom(
    pixels(4, 512, (_, y) => {
      const ring = ridge((y / 512) * 64);
      return 0.45 + ring * 0.2 + turnedNoise(0.2, y / 512) * 0.2;
    }),
    0.5,
  );

  /* Moulded rubber: a tight irregular grain. */
  const g1 = tileNoise(128, 11);
  const g2 = tileNoise(48, 23);
  const grain = (x: number, y: number, s: number) => g1(x / s, y / s) * 0.6 + g2(x / s, y / s) * 0.4;
  const grainMap = pixels(256, 256, (x, y) => grain(x, y, 256));
  const rubber = (x: number, y: number) => normalFrom(grainMap, 1.1, [x, y]);

  await breathe();

  /* Floor: 50 cm rubber tiles, scored into quarters, two by two in one square metre. */
  const s = high ? 1024 : 512;
  const speck = seeded(7);
  const fine = tileNoise(256, 31);
  const wide = tileNoise(9, 37);
  const edge = (t: number, size: number, width: number) => {
    const d = Math.min(t % size, size - (t % size));
    return Math.min(1, d / width);
  };
  const floorNormal = normalFrom(
    pixels(s, s, (x, y) => {
      const seam = Math.min(edge(x, s / 2, s / 146), edge(y, s / 2, s / 146));
      const score = Math.min(edge(x, s / 4, s / 205), edge(y, s / 4, s / 205));
      const body = 0.55 * Math.sqrt(seam) + 0.17 * score;
      return body + fine(x / s, y / s) * 0.16 + (speck() > 0.985 ? 0.05 : 0);
    }),
    2.6,
    FLOOR_TILING,
  );
  await breathe();
  const scuff = seeded(91);
  const floorRough = keep(
    texture(
      paint(512, 512, (ctx, w, h) => {
        ctx.drawImage(
          pixels(512, 512, (x, y) => 0.5 + wide(x / 512, y / 512) * 0.34 + fine(x / 512, y / 512) * 0.12),
          0,
          0,
        );
        ctx.lineCap = "round";
        for (let i = 0; i < 46; i++) {
          const x = scuff() * w;
          const y = scuff() * h;
          const a = scuff() * Math.PI;
          const l = 10 + scuff() * 70;
          ctx.strokeStyle = `rgba(255,255,255,${0.03 + scuff() * 0.09})`;
          ctx.lineWidth = 1 + scuff() * 3;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 6, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
          ctx.stroke();
        }
      }),
      RepeatWrapping,
      anisotropy,
    ),
  );

  await breathe();

  /* Roof sheet: one corrugation per tile. */
  const roof = normalFrom(
    pixels(64, 64, (x) => {
      const t = Math.abs(x / 64 - 0.5) * 2;
      return Math.min(1, Math.max(0, (t - 0.28) / 0.3)) ** 1.2;
    }),
    1.6,
    [ROOF_RIBS, 1],
  );

  /* Chain-link: woven diamonds, wires passing over and under. */
  const wire = (d: number) => Math.max(0, 1 - Math.abs(d) / 0.062);
  const fenceAlpha = keep(
    texture(
      pixels(256, 256, (x, y) => {
        const u = x / 256;
        const v = y / 256;
        const a = ((((u + v) % 1) + 1) % 1) - 0.5;
        const b = ((((u - v) % 1) + 1) % 1) - 0.5;
        return Math.min(1, Math.max(wire(a), wire(b)) * 2.2);
      }),
      RepeatWrapping,
      anisotropy,
    ),
  );

  await breathe();

  /* The neighbourhood beyond the fence: flat roofs, water tanks, trees, a few palms. */
  const horizon = keep(
    texture(
      paint(2048, 256, (ctx, w, h) => {
        const r = seeded(18);
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = ctx.strokeStyle = "#000";
        ctx.fillRect(0, h * 0.86, w, h);
        for (let x = -40; x < w; ) {
          const bw = 70 + r() * 150;
          const top = h * (0.58 + r() * 0.2);
          if (r() > 0.22) {
            ctx.fillRect(x, top, bw, h);
            if (r() > 0.35) {
              const tx = x + bw * (0.15 + r() * 0.5);
              ctx.fillRect(tx - 3, top - 8, 34, 10);
              ctx.beginPath();
              ctx.roundRect(tx, top - 34, 28, 28, 6);
              ctx.fill();
            }
            if (r() > 0.5) ctx.fillRect(x + bw * 0.8, top - 46, 2, 50);
            if (r() > 0.6) ctx.fillRect(x + bw * 0.55, top - 16, bw * 0.3, 18);
          }
          x += bw + r() * 26;
        }
        for (let i = 0; i < 17; i++) {
          const cx = r() * w;
          const size = 22 + r() * 34;
          const cy = h * (0.72 - r() * 0.2);
          ctx.fillRect(cx - 3, cy, 6, h);
          for (let k = 0; k < 150; k++) {
            const a = r() * Math.PI * 2;
            const d = r() ** 0.4 * size;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(a) * d * 1.35, cy + Math.sin(a) * d * 0.62, size * (0.05 + r() * 0.12), 0, 7);
            ctx.fill();
          }
          ctx.beginPath();
          ctx.ellipse(cx, cy, size * 1.12, size * 0.5, 0, 0, 7);
          ctx.fill();
        }
        ctx.lineCap = "round";
        for (const [px, py, lean] of [[610, 0.2, 10], [1130, 0.26, -14], [1490, 0.14, 8], [1545, 0.3, -6]] as const) {
          const top = h * py;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(px - lean, h);
          ctx.quadraticCurveTo(px - lean, h * 0.6, px, top);
          ctx.stroke();
          for (let k = 0; k < 11; k++) {
            const a = -Math.PI * (k / 10) + (r() - 0.5) * 0.2;
            const l = 40 + r() * 16;
            ctx.lineWidth = 3.4;
            ctx.beginPath();
            ctx.moveTo(px, top);
            ctx.quadraticCurveTo(px + Math.cos(a) * l * 0.6, top + Math.sin(a) * l * 0.62 - 6, px + Math.cos(a) * l, top + Math.sin(a) * l * 0.3 + 17);
            ctx.stroke();
          }
        }
      }),
      ClampToEdgeWrapping,
      anisotropy,
    ),
  );

  /* A plate's face: raised lettering picked out in white, as cast. */
  const plateFace = (pounds: number, radius: number, at: number, size: number, turns: number): PlateFace => {
    const px = radius > 0.2 && high ? 1024 : 512;
    const scale = px / (radius * 2);
    const glyphs = [...[...String(pounds)].map((c) => [c, size] as const), ["L", size * 0.5] as const, ["B", size * 0.5] as const];
    const letters = (ctx: Ctx, style: (ctx: Ctx) => void) => {
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round";
      const widths = glyphs.map(([c, cap], i) => {
        ctx.font = `900 ${cap * scale}px ${fontFamily}`;
        return ctx.measureText(c).width + size * scale * (glyphs[i + 1]?.[0] === "L" ? 0.16 : 0.05);
      });
      const total = widths.reduce((sum, v) => sum + v, 0);
      const r = at * scale;
      for (let turn = 0; turn < turns; turn++) {
        let along = -total / 2;
        glyphs.forEach(([c, cap], i) => {
          ctx.save();
          ctx.translate(px / 2, px / 2);
          ctx.rotate((turn / turns) * Math.PI * 2 + (along + widths[i] / 2) / r);
          ctx.translate(0, -r);
          ctx.font = `900 ${cap * scale}px ${fontFamily}`;
          style(ctx);
          ctx.strokeText(c, 0, 0);
          ctx.fillText(c, 0, 0);
          ctx.restore();
          along += widths[i];
        });
      }
    };
    const height = paint(px, px, (ctx) => {
      ctx.drawImage(pixels(px / 2, px / 2, (x, y) => 0.3 + grain(x, y, px / 4) * 0.09), 0, 0, px, px);
      for (const [width, level] of [[7, 96], [5, 130], [3, 176], [1, 214]] as const)
        letters(ctx, (c) => {
          c.strokeStyle = c.fillStyle = `rgb(${level},${level},${level})`;
          c.lineWidth = (width * px) / 1024;
        });
    });
    const worn = tileNoise(40, 61);
    const color = paint(px, px, (ctx) => {
      ctx.fillStyle = "#1d1d1d";
      ctx.fillRect(0, 0, px, px);
      letters(ctx, (c) => {
        c.fillStyle = "#e9e9e9";
        c.strokeStyle = "rgba(0,0,0,0)";
      });
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(pixels(256, 256, (x, y) => 0.72 + worn(x / 256, y / 256) * 0.28), 0, 0, px, px);
    });
    const rough = paint(px, px, (ctx) => {
      ctx.drawImage(pixels(256, 256, (x, y) => 0.56 + worn(y / 256, x / 256) * 0.2), 0, 0, px, px);
      letters(ctx, (c) => {
        c.fillStyle = "#707070";
        c.strokeStyle = "rgba(0,0,0,0)";
      });
    });
    return {
      color: keep(texture(color, ClampToEdgeWrapping, anisotropy, true)),
      rough: keep(texture(rough, ClampToEdgeWrapping, anisotropy)),
      normal: normalFrom(height, 1.9, [1, 1], ClampToEdgeWrapping),
    };
  };

  /* Soft round speck for chalk. */
  const mote = keep(
    texture(
      paint(64, 64, (ctx) => {
        const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        glow.addColorStop(0, "rgba(255,255,255,1)");
        glow.addColorStop(0.35, "rgba(255,255,255,.42)");
        glow.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 64, 64);
      }),
      ClampToEdgeWrapping,
      1,
    ),
  );

  return {
    knurl,
    turned,
    rubber,
    floorNormal,
    floorRough,
    roof,
    fenceAlpha,
    horizon,
    mote,
    plateFace,
    dispose() {
      toNormal.dispose();
      targets.forEach((t) => t.dispose());
      owned.forEach((t) => t.dispose());
    },
  };
}
