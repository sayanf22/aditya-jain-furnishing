// Builds the interactive room's photos into public/demo/room/ from the client's photo and the
// generated curtain looks (scripts/room/generate-curtains.mjs). Method: the "room-photo-edits"
// Kiro skill (~/.kiro/skills/room-photo-edits/SKILL.md).
//   1. Window light: the broad light falling on the original curtains (the window glow towards
//      the inner edges, its colour) is measured from the client's photo and added to the new
//      fabric by LIGHT[look] (0 = none, 1 = as strong as on the original). The fabric is only
//      brightened, keeps its own folds and weave, and already-bright pixels are spared.
//   2. Only the curtain area (plus a small margin, softened at the edge) comes from the generated
//      image; every other pixel is the client's own, so switching looks changes nothing else.
//   3. WebP at 640, 960 and 1280 px wide (the photo is 1280 px), and a round-swatch crop.
//
//   node scripts/room/build-room.mjs [--preview <look> <s> ...]   (preview: .stock/room/light-<look>-<s>.png only)
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import { PANELS_FOR_BUILD as PANELS } from "./panels.mjs";

const SRC = "intaractive_home/image.png";
const RAW = ".stock/room";
const OUT = "public/demo/room";
// The looks on the site, in order, and how much window light each takes (chosen from previews
// at 0.4–0.8 against the original: 0.75 matches its glow without washing the green out).
const LOOKS = ["peach", "sage"]; // peach: the client's photo as it is
const LIGHT = { sage: 0.75 };
const WIDTHS = [640, 960, 1280];
const W = 1280, H = 720;

const preview = process.argv.includes("--preview") ? process.argv.slice(process.argv.indexOf("--preview") + 1) : null;
await mkdir(OUT, { recursive: true });

// Where the generated pixels are used: the curtain panels plus a margin, softened at the edge.
const rect = (pad) => PANELS.map(([x0, y0, x1, y1]) => `<rect x="${x0 - pad}" y="${y0 - 3}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad + 3}" fill="#fff"/>`).join("");
const maskOf = async (pad, blur) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#000"/>${rect(pad)}</svg>`)).blur(blur).greyscale().raw().toBuffer();
const mask = await maskOf(10, 3);
// Where the window light is added: the fabric only, not the margin (the bright window gap
// beside the inner edges would otherwise come out blown white).
const fabric = await maskOf(-2, 2);
// The panels themselves (no margin), for measuring light.
const inPanel = (p) => {
  const x = p % W, y = (p / W) | 0;
  return PANELS.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
};

const base = await sharp(SRC).removeAlpha().raw().toBuffer();
// Window light on the original curtains, per colour channel: the photo blurred hard (folds and
// weave gone), divided by the curtains' own shade (the darkest fifth of the panels). 1 in the
// shade, above 1 where the window light falls; its colour is the light's colour.
const broad = await sharp(base, { raw: { width: W, height: H, channels: 3 } }).blur(16).raw().toBuffer();
const shade = (() => {
  const px = [];
  for (let p = 0; p < W * H; p++) if (inPanel(p)) px.push(p);
  const lum = (p) => 0.2126 * broad[p * 3] + 0.7152 * broad[p * 3 + 1] + 0.0722 * broad[p * 3 + 2];
  px.sort((a, b) => lum(a) - lum(b));
  const dark = px.slice(0, Math.ceil(px.length / 5));
  return [0, 1, 2].map((c) => dark.reduce((s, p) => s + broad[p * 3 + c], 0) / dark.length);
})();

// The new fabric keeps its own folds, weave and light, and takes the window light (to the power
// s: 0 = none, 1 = as strong as on the original) on top. It is only ever brightened.
async function compose(look, s) {
  if (look === "peach") return base;
  const gen = await sharp(`${RAW}/raw-${look}.png`).removeAlpha().resize(W, H).raw().toBuffer();
  const out = Buffer.alloc(base.length);
  for (let p = 0, i = 0; p < W * H; p++, i += 3) {
    const a = mask[p] / 255, f = fabric[p] / 255;
    for (let c = 0; c < 3; c++) {
      // Less on pixels that are already bright, so the window glow at the inner edges stays soft
      // instead of clipping to flat white.
      const room = 1 - (gen[i + c] / 255) ** 2;
      const gain = 1 + (Math.min(1.45, Math.max(1, broad[i + c] / shade[c]) ** s) - 1) * f * room;
      out[i + c] = Math.round(Math.min(255, gen[i + c] * gain) * a + base[i + c] * (1 - a));
    }
  }
  return out;
}
const image = (pixels) => sharp(pixels, { raw: { width: W, height: H, channels: 3 } });

if (preview) {
  for (let j = 0; j < preview.length; j += 2) {
    const [look, k] = [preview[j], Number(preview[j + 1])];
    await image(await compose(look, k)).png().toFile(`${RAW}/light-${look}-${k}.png`);
    console.log("preview", look, k);
  }
} else {
  for (const look of LOOKS) {
    const img = image(await compose(look, LIGHT[look] ?? 0));
    await img.clone().png().toFile(`${RAW}/final-${look}.png`);
    for (const w of WIDTHS) {
      const info = await img.clone().resize(w).webp({ quality: 88, effort: 6 }).toFile(`${OUT}/curtains-${look}-${w}.webp`);
      console.log(`  ${look} ${w}: ${(info.size / 1024).toFixed(1)} KB`);
    }
    // Swatch: a square of the left panel's fabric, in its lit middle.
    await img.clone().extract({ left: 470, top: 120, width: 72, height: 72 }).resize(96, 96).webp({ quality: 85 }).toFile(`${OUT}/curtains-${look}-swatch.webp`);
  }
}
