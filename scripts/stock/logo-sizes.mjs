// Smaller copies of the header logos, so a phone or laptop downloads only
// the pixels it shows. The header logo is 40-56 px tall (h-10 / h-12 /
// h-14), that is 115-161 px wide, but the files from make-logo.mjs are
// 600 px wide (~31 KB each) and both load on every page.
//
//   node scripts/stock/logo-sizes.mjs
//
// Writes public/brand/logo-{color,light}-{180,360,540}.webp from the 600 px
// files (resized by width, transparency kept). lib/logo.ts lists them in
// srcset with the 600 px file as 600w, for the header and the footer logo;
// run this again after make-logo.mjs changes the logos. The logo URL in
// structured data and link previews keeps the 600 px file.
import sharp from "sharp";
import { statSync } from "node:fs";

const DIR = "public/brand";
const WIDTHS = [180, 360, 540];

for (const name of ["logo-color", "logo-light"]) {
  const src = `${DIR}/${name}.webp`;
  console.log(`${src}  ${(statSync(src).size / 1024).toFixed(1)} KB (600 px)`);
  for (const w of WIDTHS) {
    const file = `${DIR}/${name}-${w}.webp`;
    // alphaQuality 70: the transparency is most of the file (360 px: 16.5 KB with lossless alpha, 10.4 KB
    // at 70). Laid over the header colour, the 70 copy differs from the lossless one by under one level
    // in 255 on average (largest difference the same as with lossless alpha), so nothing visible.
    await sharp(src).resize({ width: w, kernel: "lanczos3" }).webp({ quality: 90, alphaQuality: 70, effort: 6 }).toFile(file);
    const m = await sharp(file).metadata();
    console.log(`  ${file}  ${m.width}x${m.height}  ${(statSync(file).size / 1024).toFixed(1)} KB${m.hasAlpha ? "" : "  (NO ALPHA)"}`);
  }
}
