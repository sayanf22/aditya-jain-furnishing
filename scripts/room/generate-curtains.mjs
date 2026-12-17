// Makes the interactive room's curtain looks from the client's room photo
// (intaractive_home/image.png) with OpenAI's image edit endpoint, one request per look.
// Method and rules: the "room-photo-edits" Kiro skill (~/.kiro/skills/room-photo-edits/SKILL.md).
//
//   $env:OPENAI_API_KEY = "<key>"; node scripts/room/generate-curtains.mjs <look> [--quality high|xhigh] [--complexity low|medium]
//
// The key is read from the environment only; it is never written to a file. Model and settings
// follow the OpenAI image generation guide (developers.openai.com/api/docs/guides/image-generation):
// gpt-image-2.6-sunburst ("where editing precision matters most"), the room photo first, a markup
// layer that circles the curtains, and a close-up of the original curtains as a second
// (reference) image so the new fabric is lit the same way, at the photo's own 1280x720 size.
// The raw result goes to .stock/room/raw-<look>.png; scripts/room/build-room.mjs then keeps only
// the curtains from it and matches their light to the original photo.
import { writeFile, mkdir } from "node:fs/promises";
import sharp from "sharp";
import { PANELS_FOR_BUILD as PANELS } from "./panels.mjs";

const SRC = "intaractive_home/image.png";
const OUT = ".stock/room";
const KEY = process.env.OPENAI_API_KEY;
if (!KEY) throw new Error("Set OPENAI_API_KEY first.");

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const look = process.argv[2];
const quality = arg("quality", "high");
const complexity = arg("complexity", "medium");

// What stays exactly as it is, and how the new fabric must be lit (read off the original photo:
// daylight from the window between the panels, warm and soft).
const LIGHT =
  "Light the new curtains exactly the way the original curtains are lit in this photo (the second image is a close-up of them). Daylight comes in through the window between the two panels: the inner edge of each panel, the side facing the window, catches the most light and glows brighter and warmer, with a soft bright rim where the light grazes the fabric; the light fades gradually towards the outer edges, which sit in soft shade. Every pleat has a lit ridge and a soft shadow in its valley, the gathered heading under the rod has small shadows between the pleats, and the folds near the floor are a little darker. Match the photo's exposure, warm colour temperature, contrast, softness and fine grain, so the curtains look photographed in this room at the same moment, not pasted in.";
const KEEP =
  "Keep exactly the same size, position and outline of both curtain panels, the same pleated heading, the same number and spacing of folds and the same drape, and the same rod and rings. Keep everything else in the photo exactly unchanged: the floral wallpaper, the wooden blind, the window and the garden, the grey sofa and its cushions, the plant, the lamp, the side tables, the yellow ottoman and tray, the rug and the wooden floor. Remove the red outlines from the finished photo. Photorealistic, same camera.";
const LOOKS = {
  sage: "Change only the two curtain panels inside the red outlines: make them sage green velvet curtains, a soft muted green with the short, dense pile of real velvet, so the lit ridges show a gentle silvery sheen and the valleys look deeper and richer in colour. They are lined and opaque, so the window light does not shine through them; it lights their surface and edges instead.",
  charcoal: "Change only the two curtain panels inside the red outlines: make them charcoal grey linen curtains with a fine, visible slub weave. They are lined and opaque, so the window light does not shine through them; it lights their surface and edges instead.",
};
if (!LOOKS[look]) throw new Error(`Pick one look: ${Object.keys(LOOKS).join(", ")}`);

async function markup() {
  const pad = 8;
  const rects = PANELS.map(([x0, y0, x1, y1]) => `<rect x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad}" rx="10" fill="none" stroke="#ff0000" stroke-width="6"/>`).join("");
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">${rects}</svg>`);
  return sharp({ create: { width: 1280, height: 720, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: svg }]).png().toBuffer();
}

await mkdir(OUT, { recursive: true });
// The photo is 1672x941 since 17 Dec 2026; the request, the markup and the panel boxes are
// 1280x720 (build-room.mjs scales the result back up).
const photo = await sharp(SRC).resize(1280, 720, { fit: "fill" }).png().toBuffer();
const layer = await markup();
// The window wall with both original curtains, enlarged, as the lighting reference.
const closeUp = await sharp(photo).extract({ left: 400, top: 0, width: 480, height: 384 }).resize(1200, 960).png().toBuffer();

const form = new FormData();
form.append("model", "gpt-image-2.6-sunburst");
form.append("image[]", new Blob([photo], { type: "image/png" }), "room.png");
form.append("image[]", new Blob([closeUp], { type: "image/png" }), "original-curtains-close-up.png");
form.append("markup", new Blob([layer], { type: "image/png" }), "markup.png");
form.append("prompt", `${LOOKS[look]} ${LIGHT} ${KEEP}`);
form.append("size", "1280x720");
form.append("quality", quality);
form.append("complexity", complexity);
form.append("output_format", "png");
const started = Date.now();
const res = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: form });
const body = await res.json();
if (!res.ok) {
  console.log(look, res.status, JSON.stringify(body.error ?? body).slice(0, 800));
  process.exit(1);
}
await writeFile(`${OUT}/raw-${look}.png`, Buffer.from(body.data[0].b64_json, "base64"));
await writeFile(`${OUT}/usage-${look}.json`, JSON.stringify({ quality, complexity, usage: body.usage ?? {} }, null, 1));
console.log(look, "ok", `${((Date.now() - started) / 1000).toFixed(0)} s`, quality, complexity, JSON.stringify(body.usage ?? {}));
