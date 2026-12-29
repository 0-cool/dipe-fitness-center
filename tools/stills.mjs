/**
 * Photographs every scene for public/film. Visitors see these when they ask for
 * reduced motion or their device cannot run the live film.
 *
 * Run it after changing anything in src/film/set:
 *   npm run build && npm start        (in one terminal)
 *   npm run stills                    (in another; needs Chrome installed)
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import sharp from "sharp";

const site = process.env.SITE ?? "http://localhost:3000";
const FORMATS = { wide: [1920, 1080], tall: [1080, 1920] };
const out = new URL("../public/film/", import.meta.url);
const ids = [...(await readFile(new URL("../src/content/scenes.ts", import.meta.url), "utf8")).matchAll(/^ {4}id: "(.+)"/gm)].map((m) => m[1]);

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=default", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});

for (const [format, [width, height]] of Object.entries(FORMATS)) {
  const context = await browser.newContext({ viewport: { width, height } });
  // Full quality, whatever this machine is. Without a graphics card it works too, slowly.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 16 });
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return original.call(this, type, options && { ...options, failIfMajorPerformanceCaveat: false });
    };
  });
  for (const id of ids) {
    const page = await context.newPage();
    await page.goto(`${site}/#${id}`);
    await page.addStyleTag({ content: ".film-header, .film-scenes, .load { display: none !important }" });
    await page.waitForSelector('.film[data-mode="live"][data-rest]', { timeout: 180_000 });
    const picture = await sharp(await page.screenshot()).greyscale().webp({ quality: 74, effort: 6 }).toBuffer();
    await writeFile(new URL(`${id}-${format}.webp`, out), picture);
    console.log(`${id}-${format}.webp  ${Math.round(picture.length / 1024)} KB`);
    await page.close();
  }
  await context.close();
}
await browser.close();
