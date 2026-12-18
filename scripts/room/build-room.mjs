// Builds the interactive room's photos into public/demo/room/ from the client's photo and the
// generated curtain looks (scripts/room/generate-curtains.mjs). Method: the "room-photo-edits"
// Kiro skill (~/.kiro/skills/room-photo-edits/SKILL.md).
//   1. Window light: the broad light falling on the original curtains (the window glow towards
//      the inner edges, its colour) is measured from the client's photo and added to the new
//      fabric by LIGHT[look] (0 = none, 1 = as strong as on the original). The fabric is only
//      brightened, keeps its own folds and weave, and already-bright pixels are spared.
//   2. Only the curtain area (plus a small margin, softened at the edge) comes from the generated
//      image; every other pixel is the client's own, so switching looks changes nothing else.
//   3. The client's photo as it is (the peach curtains) is the room's base photo. Each other look is
//      a transparent layer over a fixed box around both curtains (LAYER), holding the new pixels
//      themselves with the mask as alpha (straight alpha: the browser blends them over the photo,
//      which gives the checked composite again), so the site shows one photo plus a small layer per
//      look instead of a whole photo per look, and any curtains go with any cushions.
//   4. WebP at 640, 960, 1280 and the photo's own width (1672 px since the client's full-size
//      photo of 17 Dec 2026): the photo (curtains-peach-<w>), the layers (curtains-<look>-layer-<w>,
//      at the same scale), and a round-swatch crop per look.
// Everything runs at the photo's own size. The curtain boxes (panels.mjs) and the generated
// looks are 1280x720, so both are scaled up to it; the generated fabric is sharpened a little
// after scaling so it is as crisp as the photo around it (SHARPEN).
//
//   node scripts/room/build-room.mjs [look ...]                  (default: every look in LOOKS)
//   node scripts/room/build-room.mjs --preview <look> <s> ...    (preview: .stock/room/light-<look>-<s>.png only)
// Writes .stock/room/final-<look>.png (the whole photo, for the checks) and layer-<look>.png.
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import { PANELS_FOR_BUILD } from "./panels.mjs";

const SRC = "intaractive_home/image.png";
const RAW = ".stock/room";
const OUT = "public/demo/room";
// The looks on the site, in order, and how much window light each takes (chosen from previews
// at 0.4–0.8 against the original: sage 0.75 matches its glow without washing the green out;
// the pale weave 0.7, as 0.8 starts to flatten its inner edges towards white; the grey-green weave
// 0.7, as at 0.8 the right panel's inner edge turns pale).
const LOOKS = ["peach", "sage", "weave-beige", "weave-green"]; // peach: the client's photo as it is
const LIGHT = { sage: 0.75, "weave-beige": 0.7, "weave-green": 0.7 };
// x0, y0, x1, y1 in the photo: the box every curtain layer covers (LAYER_CURTAINS in RoomStudio.tsx).
// The mask (the panels, a margin and its soft edge) must end inside it; checked below.
const LAYER = [548, 16, 1126, 476];
// 0.45: the scaled-up fabric then has as much fine detail per pixel, relative to its 1280 px
// self, as the client's photo has at 1672 against 1280 (0.74; unsharpened 0.62).
const SHARPEN = Number(process.env.SHARPEN ?? 0.45);

const { width: W, height: H } = await sharp(SRC).metadata();
const sx = W / 1280, sy = H / 720, s1 = Math.max(sx, sy);
const PANELS = PANELS_FOR_BUILD.map(([x0, y0, x1, y1]) => [Math.round(x0 * sx), Math.round(y0 * sy), Math.round(x1 * sx), Math.round(y1 * sy)]);
const WIDTHS = [...[640, 960, 1280].filter((w) => w < W), W];
const px = (n) => Math.round(n * s1);

const preview = process.argv.includes("--preview") ? process.argv.slice(process.argv.indexOf("--preview") + 1) : null;
await mkdir(OUT, { recursive: true });

// Where the generated pixels are used: the curtain panels plus a margin, softened at the edge.
const rect = (pad) => PANELS.map(([x0, y0, x1, y1]) => `<rect x="${x0 - pad}" y="${y0 - px(3)}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad + px(3)}" fill="#fff"/>`).join("");
const maskOf = async (pad, blur) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#000"/>${rect(pad)}</svg>`)).blur(blur).greyscale().raw().toBuffer();
const mask = await maskOf(px(10), 3 * s1);
// Where the window light is added: the fabric only, not the margin (the bright window gap
// beside the inner edges would otherwise come out blown white).
const fabric = await maskOf(-px(2), 2 * s1);
// The panels themselves (no margin), for measuring light.
const inPanel = (p) => {
  const x = p % W, y = (p / W) | 0;
  return PANELS.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
};

const base = await sharp(SRC).removeAlpha().raw().toBuffer();
// Window light on the original curtains, per colour channel: the photo blurred hard (folds and
// weave gone), divided by the curtains' own shade (the darkest fifth of the panels). 1 in the
// shade, above 1 where the window light falls; its colour is the light's colour.
const broad = await sharp(base, { raw: { width: W, height: H, channels: 3 } }).blur(16 * s1).raw().toBuffer();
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
// Returns the whole photo with the new curtains (`out`) and the new pixels themselves (`top`, what
// the layer holds; `out` is `top` laid over the photo with the mask as alpha).
async function compose(look, s) {
  if (look === "peach") return { out: base, top: base };
  const scaled = await sharp(`${RAW}/raw-${look}.png`).removeAlpha().resize(W, H, { fit: "fill", kernel: "lanczos3" }).png().toBuffer();
  const gen = await (W > 1280 && SHARPEN > 0 ? sharp(scaled).sharpen({ sigma: SHARPEN }) : sharp(scaled)).raw().toBuffer();
  const out = Buffer.alloc(base.length);
  const top = Buffer.alloc(base.length);
  for (let p = 0, i = 0; p < W * H; p++, i += 3) {
    const a = mask[p] / 255, f = fabric[p] / 255;
    for (let c = 0; c < 3; c++) {
      // Less on pixels that are already bright, so the window glow at the inner edges stays soft
      // instead of clipping to flat white.
      const room = 1 - (gen[i + c] / 255) ** 2;
      const gain = 1 + (Math.min(1.45, Math.max(1, broad[i + c] / shade[c]) ** s) - 1) * f * room;
      const v = Math.min(255, gen[i + c] * gain);
      top[i + c] = Math.round(v);
      out[i + c] = Math.round(v * a + base[i + c] * (1 - a));
    }
  }
  return { out, top };
}
const image = (pixels) => sharp(pixels, { raw: { width: W, height: H, channels: 3 } });

// The layer box with the mask as alpha, at the photo's own size.
const [lx0, ly0, lx1, ly1] = LAYER;
const LW = lx1 - lx0, LH = ly1 - ly0;
for (let p = 0; p < W * H; p++) {
  const x = p % W, y = (p / W) | 0;
  if (mask[p] > 0 && (x < lx0 || x >= lx1 || y < ly0 || y >= ly1)) throw new Error(`LAYER box too small: the mask reaches ${x},${y}`);
}
function layerOf(top) {
  const rgba = Buffer.alloc(LW * LH * 4);
  for (let y = 0; y < LH; y++)
    for (let x = 0; x < LW; x++) {
      const p = (ly0 + y) * W + lx0 + x, q = (y * LW + x) * 4;
      rgba[q] = top[p * 3];
      rgba[q + 1] = top[p * 3 + 1];
      rgba[q + 2] = top[p * 3 + 2];
      rgba[q + 3] = mask[p];
    }
  return sharp(rgba, { raw: { width: LW, height: LH, channels: 4 } });
}

if (preview) {
  for (let j = 0; j < preview.length; j += 2) {
    const [look, k] = [preview[j], Number(preview[j + 1])];
    await image((await compose(look, k)).out).png().toFile(`${RAW}/light-${look}-${k}.png`);
    console.log("preview", look, k);
  }
} else {
  const looks = process.argv.slice(2).length ? process.argv.slice(2) : LOOKS;
  for (const look of looks) {
    const { out, top } = await compose(look, LIGHT[look] ?? 0);
    const img = image(out);
    await img.clone().png().toFile(`${RAW}/final-${look}.png`);
    if (look === "peach") {
      // The room's base photo: the client's photo as it is.
      for (const w of WIDTHS) {
        const info = await img.clone().resize(w).webp({ quality: 88, effort: 6 }).toFile(`${OUT}/curtains-peach-${w}.webp`);
        console.log(`  photo ${w}: ${(info.size / 1024).toFixed(1)} KB`);
      }
    } else {
      // sharp premultiplies the alpha when it resizes, so the soft edge keeps its colour.
      const layer = layerOf(top);
      await layer.clone().png().toFile(`${RAW}/layer-${look}.png`);
      for (const w of WIDTHS) {
        const lw = Math.round((LW * w) / W);
        const info = await (w === W ? layer.clone() : layer.clone().resize(lw, Math.round((LH * w) / W), { kernel: "lanczos3" })).webp({ quality: 88, effort: 6 }).toFile(`${OUT}/curtains-${look}-layer-${w}.webp`);
        console.log(`  ${look} ${w}: layer ${lw} px wide, ${(info.size / 1024).toFixed(1)} KB`);
      }
    }
    // Swatch: a square of the left panel's fabric, in its lit middle.
    await img.clone().extract({ left: Math.round(470 * sx), top: Math.round(120 * sy), width: px(72), height: px(72) }).resize(96, 96).webp({ quality: 85 }).toFile(`${OUT}/curtains-${look}-swatch.webp`);
  }
}
