// Builds the interactive room's base photo into public/demo/room/: the client's photo as it is (with
// its peach curtains), as WebP at 640, 960, 1280 and the photo's own width (1672 px since the client's
// full-size photo of 17 Dec 2026), named curtains-peach-<w>.webp. Method: the "room-photo-edits" Kiro
// skill (~/.kiro/skills/room-photo-edits/SKILL.md).
// Every other look of every item (curtains, cushions, sofa, ottoman, rug, wallpaper) is a layer over
// this photo, built by scripts/room/build-layers.py <item> (public/demo/room/<item>/), and the edge
// layers between items by scripts/room/stack.py (public/demo/room/edges/).
//
//   node scripts/room/build-room.mjs
// Writes .stock/room/final-peach.png (the whole photo, for the checks) and the WebPs.
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const SRC = "intaractive_home/image.png";
const RAW = ".stock/room";
const OUT = "public/demo/room";

const { width: W } = await sharp(SRC).metadata();
const WIDTHS = [...[640, 960, 1280].filter((w) => w < W), W];
await mkdir(OUT, { recursive: true });

const img = sharp(SRC).removeAlpha();
await img.clone().png().toFile(`${RAW}/final-peach.png`);
for (const w of WIDTHS) {
  const info = await img.clone().resize(w).webp({ quality: 88, effort: 6 }).toFile(`${OUT}/curtains-peach-${w}.webp`);
  console.log(`  photo ${w}: ${(info.size / 1024).toFixed(1)} KB`);
}
