// The client's own photos (17 Dec 2026, Google Drive folder "updates/"): the three Home
// slides and the About and Contact page headers. Each becomes public/demo/<name>-<width>.webp,
// the same files and keys the stand-in stock photos used, so nothing else changes, and its
// sizes.json entry is rewritten (widths, and the photo's own shape: the frames crop with
// object-cover, so the photos are not cut to 16:9 here).
//
// Widths: 640 / 1080 / 1440 (phones at 1x / 2x / 3x, laptops) and the photo's own width as the
// largest (the carpets photo, 2560 px, stops at 2048); never enlarged. WebP q80, effort 6. Files of widths no longer made are moved to
// .stock/dropped/ (not deleted).
//
//   node scripts/stock/client-photos.mjs
import { mkdir, readFile, rename, writeFile, access } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const SRC = "updates/drive-download-20261217T145010Z-1-001";
const OUT = "public/demo";
const DROPPED = ".stock/dropped";
const PHOTOS = [
  { name: "hero-upholstery", file: "TOP SLIDESHOW/Upholstery Home Slideshow.png" },
  { name: "hero-curtains", file: "TOP SLIDESHOW/Curtains and Blinds Slideshow.png" },
  { name: "hero-carpets", file: "TOP SLIDESHOW/Carpets and Mats Home page slideshow.jpg", max: 2048 },
  { name: "about-hero", file: "ABOUT US HEADER.png" },
  { name: "contact-hero", file: "Contact Us Header.png" },
];
const STEPS = [640, 1080, 1440];
const QUALITY = 80;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const exists = (f) => access(f).then(() => true, () => false);
const sizesFile = path.join(OUT, "sizes.json");
const sizes = JSON.parse(await readFile(sizesFile, "utf8"));
await mkdir(DROPPED, { recursive: true });

for (const p of PHOTOS) {
  const input = path.join(SRC, p.file);
  const { width, height } = await sharp(input).metadata();
  const largest = Math.min(width, p.max ?? width);
  // A step within 10% of the largest width is left out (1440 next to 1448 adds nothing).
  const widths = [...STEPS.filter((w) => w < largest * 0.9), largest];
  const old = sizes[p.name]?.widths ?? [];
  for (const w of old.filter((w) => !widths.includes(w))) {
    const f = path.join(OUT, `${p.name}-${w}.webp`);
    if (await exists(f)) await rename(f, path.join(DROPPED, `${p.name}-${w}.webp`));
  }
  const made = [];
  for (const w of widths) {
    const info = await sharp(input).resize(w).webp({ quality: QUALITY, effort: 6 }).toFile(path.join(OUT, `${p.name}-${w}.webp`));
    made.push(`${w}: ${(info.size / 1024).toFixed(0)} KB`);
  }
  const g = gcd(width, height);
  sizes[p.name] = { widths, aspect: [width / g, height / g] };
  console.log(`${p.name} (${width}x${height}) ${made.join(", ")}`);
}
await writeFile(sizesFile, JSON.stringify(sizes, null, 2) + "\n");
console.log("sizes.json updated");
