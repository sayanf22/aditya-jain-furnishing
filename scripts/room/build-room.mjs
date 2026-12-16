// Builds the interactive room's photos into public/demo/room/ from the client's photo and the two
// generated curtain looks (scripts/room/generate-curtains.mjs):
//   - each look keeps only the curtain area from the generated image (feathered edge) and the
//     client's own pixels everywhere else, so switching looks changes nothing but the curtains;
//   - every look is saved as WebP at 640, 960 and 1280 px wide (the photo is 1280 px), plus a
//     small round-swatch crop of its fabric.
//
//   node scripts/room/build-room.mjs
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import { PANELS_FOR_BUILD as PANELS } from "./panels.mjs";

const SRC = "intaractive_home/image.png";
const RAW = ".stock/room";
const OUT = "public/demo/room";
const LOOKS = ["peach", "sage", "charcoal"]; // peach: the client's photo as it is
const WIDTHS = [640, 960, 1280];

await mkdir(OUT, { recursive: true });
const W = 1280, H = 720;

// White where the generated pixels are used: the curtain panels plus a margin, softened at the edge.
const pad = 10;
const rects = PANELS.map(([x0, y0, x1, y1]) => `<rect x="${x0 - pad}" y="${y0 - 3}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad + 3}" fill="#fff"/>`).join("");
const mask = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#000"/>${rects}</svg>`))
  .blur(3)
  .greyscale()
  .raw()
  .toBuffer();

const base = await sharp(SRC).removeAlpha().raw().toBuffer();
for (const look of LOOKS) {
  let pixels = base;
  if (look !== "peach") {
    const gen = await sharp(`${RAW}/raw-${look}.png`).removeAlpha().resize(W, H).raw().toBuffer();
    pixels = Buffer.alloc(base.length);
    let outside = 0, outsideN = 0;
    for (let i = 0, p = 0; p < W * H; p++, i += 3) {
      const a = mask[p] / 255;
      for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(gen[i + c] * a + base[i + c] * (1 - a));
      if (a === 0) {
        outside += Math.abs(gen[i] - base[i]) + Math.abs(gen[i + 1] - base[i + 1]) + Math.abs(gen[i + 2] - base[i + 2]);
        outsideN++;
      }
    }
    console.log(look, "mean change outside the curtains in the generated image:", (outside / outsideN / 3).toFixed(2), "(0-255; not used)");
  }
  const img = sharp(pixels, { raw: { width: W, height: H, channels: 3 } });
  await img.clone().png().toFile(`${RAW}/final-${look}.png`);
  for (const w of WIDTHS) {
    const info = await img.clone().resize(w).webp({ quality: 88, effort: 6 }).toFile(`${OUT}/curtains-${look}-${w}.webp`);
    console.log(`  ${look} ${w}: ${(info.size / 1024).toFixed(1)} KB`);
  }
  // Swatch: a square of the left panel's fabric.
  await img.clone().extract({ left: 470, top: 120, width: 72, height: 72 }).resize(96, 96).webp({ quality: 85 }).toFile(`${OUT}/curtains-${look}-swatch.webp`);
}
