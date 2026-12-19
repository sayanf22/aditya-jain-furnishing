// Makes the interactive room's curtain looks from the client's room photo
// (intaractive_home/image.png) with OpenAI's image edit endpoint, one request per look.
// Method and rules: the "room-photo-edits" Kiro skill (~/.kiro/skills/room-photo-edits/SKILL.md).
//
//   node scripts/room/generate-curtains.mjs <look> [--quality high|xhigh] [--complexity low|medium] [--dry] [--again]
//
// The key comes from openai-key.mjs (OPENAI_API_KEY, else the gitignored .secrets/openai.key). Model and settings
// follow the OpenAI image generation guide (developers.openai.com/api/docs/guides/image-generation):
// gpt-image-2.6-sunburst ("where editing precision matters most"), the room photo first, a close-up of
// the original curtains as a second (reference) image so the new fabric is lit the same way, then,
// for the looks made from the client's own curtain fabrics, a flat crop of that fabric
// (scripts/room/curtain-refs.py) as the third image; a markup layer circles the curtains. The
// request is 1280x720.
// The raw result goes to .stock/room/raw-<look>.png (an existing raw is only requested again with
// --again, and is then kept as raw-<look>-v<n>.png); scripts/room/build-room.mjs then keeps only the
// curtains from it and adds the original's window light. --dry prints the prompt and sends nothing.
import { readFile, writeFile, mkdir, rename, access } from "node:fs/promises";
import sharp from "sharp";
import { PANELS_FOR_BUILD as PANELS } from "./panels.mjs";
import { openaiKey } from "./openai-key.mjs";
import { guard } from "./edit-request.mjs";

const SRC = "intaractive_home/image.png";
const OUT = ".stock/room";
const REFS = ".stock/room/curtains";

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
  "Light the new curtains exactly the way the original curtains are lit in this photo (the second image is a close-up of them). Daylight comes in through the window between the two panels: the inner part of each panel, the side facing the window, catches the most light and glows brightest, in a band about a third of the panel wide that peaks just inside the inner edge, with a soft, pale warm-white rim where the light grazes the fabric; the light fades gradually towards the outer edges, which sit in soft shade. Every pleat has a lit ridge and a soft shadow in its valley, the gathered heading under the rod is a little darker and has small shadows between the pleats, and the folds near the bottom are a little darker too. Match the photo's exposure, warm colour temperature, contrast, softness and fine grain, so the curtains look photographed in this room at the same moment, not pasted in.";
const KEEP =
  "Keep exactly the same size, position and outline of both curtain panels, the same pleated heading, the same number and spacing of folds and the same drape, and the same rod and rings. Keep everything else in the photo exactly unchanged: the floral wallpaper, the wooden blind, the window and the garden, the grey sofa and its cushions, the plant, the lamp, the side tables, the yellow ottoman and tray, the rug and the wooden floor. Remove the red outlines from the finished photo. Photorealistic, same camera.";
// For the client's fabrics: how to use the third image.
const FABRIC =
  "The third image is the client's own curtain fabric, photographed flat in the showroom under neutral light: copy its colour, weave and pattern faithfully, at the scale given, so it is recognisably that fabric. In the room it takes the room's warm daylight the same way the original curtains do, so its colour warms only as much as theirs.";
const OPAQUE = "They are lined and opaque, so the window light does not shine through them; it lights their surface and edges instead.";
const change = (what) => `Change only the two curtain panels inside the red outlines: make them ${what} ${OPAQUE}`;
// fabric: the reference crop (curtain-refs.py) sent as the third image, for the client's fabrics.
const LOOKS = {
  sage: { text: "Change only the two curtain panels inside the red outlines: make them sage green velvet curtains, a soft muted green with the short, dense pile of real velvet, so the lit ridges show a gentle silvery sheen and the valleys look deeper and richer in colour. They are lined and opaque, so the window light does not shine through them; it lights their surface and edges instead." },
  charcoal: { text: "Change only the two curtain panels inside the red outlines: make them charcoal grey linen curtains with a fine, visible slub weave. They are lined and opaque, so the window light does not shine through them; it lights their surface and edges instead." },
  "weave-beige": {
    fabric: "weave-beige",
    text: change(
      "curtains in the third image's fabric: a medium-heavy, textured woven fabric in warm greige (a soft beige-taupe) with a pronounced horizontal slub, thick and thin threads with small pale cream flecks and nubs, and a dry, matte handle with no sheen. The third image shows a piece about a fifth of one panel's width, so in this room the slubs are small: they read as a soft, fine horizontal texture with tiny pale flecks running across each panel, and the fabric's body gives the folds soft, rounded ridges.",
    ),
  },
  "weave-green": {
    fabric: "weave-green",
    text: change(
      "curtains in the third image's fabric: a medium-weight, finely slubbed woven fabric in a muted grey-green (a soft, cool sea-green grey), with fine horizontal thread lines of slightly lighter and darker green-grey and a matte, dry handle with no sheen. The third image shows a piece about a fifth of one panel's width, so in this room the weave is fine: it reads as faint horizontal lines across each panel.",
    ),
  },
  "jacquard-blue": {
    fabric: "jacquard-blue",
    text: change(
      "curtains in the third image's fabric: a woven jacquard with a smooth, neutral mid-grey ground (a soft pewter grey, neither blue nor brown) and an abstract, distressed pattern of irregular cream and soft copper-tan patches, specks and thin veins, like weathered plaster. The pattern is woven in as tiny raised floats, so it has a soft satin sheen where it catches the light while the ground stays matte. The third image shows a piece about a fifth of one panel's width, so in this room the pattern is small: most patches are no bigger than two or three fingers, with scattered specks and thin veins between them, spread unevenly down each panel and following the folds. There are no large blotches and no scale-like or mesh texture.",
    ),
  },
  "jacquard-taupe": {
    fabric: "jacquard-taupe",
    text: change(
      "curtains in the third image's fabric: a woven jacquard in warm taupe with a small, regular raised pattern of tiny oval and bow-tie shapes in close rows, pale silver-beige on a darker taupe ground, so the surface has a soft, even textured shimmer. The third image shows a piece about a fifth of one panel's width, so in this room the shapes are tiny: they read as a fine, even, slightly shimmering texture, and the raised pattern catches light on the lit ridges of the folds.",
    ),
  },
  "crosshatch-grey": {
    fabric: "crosshatch-grey",
    text: change(
      "curtains in the third image's fabric: a medium-weight, linen-look woven fabric in light warm grey with a visible crosshatch of slightly paler and darker threads running across and down, and a matte, dry handle with no sheen. The third image shows a piece about a fifth of one panel's width, so in this room the crosshatch is fine: it reads as a soft linen texture.",
    ),
  },
  "arcs-beige": {
    fabric: "arcs-beige",
    text: change(
      "curtains in the third image's fabric: a woven fabric with a warm beige-taupe ground and a pattern of sweeping, overlapping arcs made of pale off-white brush-stroke lines, like small fans, with a matte finish. The third image shows a piece about 20 centimetres wide (its threads are about a millimetre apart), about half of one panel's width as it hangs. So the arcs are small: each fan of arcs is about 12 to 15 centimetres across, about a third of a panel's width, and each band of pale lines is about 5 centimetres thick, drawn in thin lines a few millimetres wide. The fans overlap and repeat about every 15 centimetres, so about eight of them follow one another down each panel from the rod to the sofa back and two or three sit side by side across it. Keep them this small and do not enlarge them into a few big sweeps. The pattern follows the folds, breaking slightly where the fabric turns into a valley.",
    ),
  },
  "velvet-fuchsia": {
    fabric: "velvet-fuchsia",
    text: change(
      "velvet curtains in the third image's fabric: a deep raspberry pink velvet (a vivid, cool pink-red) with the short, dense pile of real velvet, so the lit ridges show a lighter, pinker sheen and the valleys look deeper and richer, almost crimson.",
    ),
  },
  "velvet-green": {
    fabric: "velvet-green",
    text: change(
      "velvet curtains in the third image's fabric: a soft, cool mint green velvet with a grey cast (a greyed mint, a clean green with no yellow or olive in it), with the short, dense pile of real velvet and a faintly mottled, crushed surface, so the lit ridges show a pale silvery sheen and the valleys look deeper and a little darker green.",
    ),
  },
};
const L = LOOKS[look];
if (!L) throw new Error(`Pick one look: ${Object.keys(LOOKS).join(", ")}`);
const prompt = L.fabric ? `${L.text} ${FABRIC} ${LIGHT} ${KEEP}` : `${L.text} ${LIGHT} ${KEEP}`;
if (process.argv.includes("--dry")) {
  console.log(prompt);
  process.exit(0);
}

const exists = (p) => access(p).then(() => true, () => false);
const raw = `${OUT}/raw-${look}.png`;
if (await exists(raw)) {
  if (!process.argv.includes("--again")) throw new Error(`${raw} exists; add --again to request this look once more.`);
  let n = 1;
  while (await exists(`${OUT}/raw-${look}-v${n}.png`)) n++;
  await rename(raw, `${OUT}/raw-${look}-v${n}.png`);
  if (await exists(`${OUT}/usage-${look}.json`)) await rename(`${OUT}/usage-${look}.json`, `${OUT}/usage-${look}-v${n}.json`);
}
const KEY = await openaiKey();
await guard();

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
if (L.fabric) form.append("image[]", new Blob([await readFile(`${REFS}/ref-${L.fabric}.png`)], { type: "image/png" }), `curtain-fabric-${look}.png`);
form.append("markup", new Blob([layer], { type: "image/png" }), "markup.png");
form.append("prompt", prompt);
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
await writeFile(raw, Buffer.from(body.data[0].b64_json, "base64"));
// Prices per 1M tokens for gpt-image-2.6-sunburst (developers.openai.com/api/docs/models, Dec 2026).
const u = body.usage ?? {};
const usd = ((u.input_tokens_details?.text_tokens ?? 0) * 5 + (u.input_tokens_details?.image_tokens ?? 0) * 8 + (u.output_tokens ?? 0) * 30) / 1e6;
await writeFile(`${OUT}/usage-${look}.json`, JSON.stringify({ quality, complexity, usd: Number(usd.toFixed(4)), usage: u, prompt }, null, 1));
console.log(look, "ok", `${((Date.now() - started) / 1000).toFixed(0)} s`, quality, complexity, `$${usd.toFixed(4)}`, JSON.stringify(u));
