// One-off: makes the interactive room's curtain looks from the client's room photo
// (intaractive_home/image.png) with OpenAI's image edit endpoint, one request per look.
//
//   $env:OPENAI_API_KEY = "<key>"; node scripts/room/generate-curtains.mjs [look ...]
//
// The key is read from the environment only; it is never written to a file. Model and settings
// follow the OpenAI image generation guide (developers.openai.com/api/docs/guides/image-generation):
// gpt-image-2.6-sunburst ("where editing precision matters most"), a markup layer that circles the
// curtains, low complexity (suits focused edits; higher can add unwanted changes), the photo's own
// 1280x720 size. Raw results go to .stock/room/raw-<look>.png; scripts/room/build-room.mjs then
// keeps only the curtains from them, so the rest of the room stays exactly the client's photo.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import sharp from "sharp";

const SRC = "intaractive_home/image.png";
const OUT = ".stock/room";
const KEY = process.env.OPENAI_API_KEY;
if (!KEY) throw new Error("Set OPENAI_API_KEY first.");

// Curtain panels in the 1280x720 photo (left, right): x0, y0, x1, y1.
export const PANELS = [
  [442, 27, 556, 341],
  [727, 27, 840, 341],
];

const KEEP =
  "Keep exactly the same size, position and outline of both curtain panels, the same pleated heading, folds and drape, and the same rod and rings. Keep the soft daylight falling on them. Keep everything else in the photo exactly unchanged: the floral wallpaper, the wooden blind, the window and the garden, the grey sofa and its cushions, the plant, the lamp, the side tables, the yellow ottoman and tray, the rug and the wooden floor. Remove the red outlines from the finished photo. Photorealistic, same camera and lighting.";
const LOOKS = {
  sage: `Change only the two curtain panels inside the red outlines: make them opaque sage green velvet curtains with a soft, even sheen. ${KEEP}`,
  charcoal: `Change only the two curtain panels inside the red outlines: make them opaque charcoal grey linen curtains with a fine, visible woven texture. ${KEEP}`,
};

async function markup() {
  const pad = 8;
  const rects = PANELS.map(([x0, y0, x1, y1]) => `<rect x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad}" rx="10" fill="none" stroke="#ff0000" stroke-width="6"/>`).join("");
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">${rects}</svg>`);
  return sharp({ create: { width: 1280, height: 720, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: svg }]).png().toBuffer();
}

await mkdir(OUT, { recursive: true });
const photo = await readFile(SRC);
const layer = await markup();
await writeFile(`${OUT}/markup.png`, layer);

for (const look of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LOOKS)) {
  const form = new FormData();
  form.append("model", "gpt-image-2.6-sunburst");
  form.append("image", new Blob([photo], { type: "image/png" }), "room.png");
  form.append("markup", new Blob([layer], { type: "image/png" }), "markup.png");
  form.append("prompt", LOOKS[look]);
  form.append("size", "1280x720");
  form.append("quality", "high");
  form.append("complexity", "low");
  form.append("output_format", "png");
  const started = Date.now();
  const res = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: form });
  const body = await res.json();
  if (!res.ok) {
    console.log(look, res.status, JSON.stringify(body.error ?? body).slice(0, 600));
    continue;
  }
  await writeFile(`${OUT}/raw-${look}.png`, Buffer.from(body.data[0].b64_json, "base64"));
  await writeFile(`${OUT}/usage-${look}.json`, JSON.stringify(body.usage ?? {}, null, 1));
  console.log(look, "ok", `${((Date.now() - started) / 1000).toFixed(0)} s`, JSON.stringify(body.usage ?? {}));
}
