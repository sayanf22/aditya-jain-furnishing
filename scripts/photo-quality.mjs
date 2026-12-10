// How small can a photo get before anyone could see the difference?
//   node scripts/photo-quality.mjs --mode upload|reencode [--out file.json]
// Measure: SSIMULACRA 2 (https://github.com/cloudinary/ssimulacra2), a perceptual score from 0 to 100.
// Its README: 90 = very high quality, impossible to tell apart at 1:1 from normal viewing distance;
// 80 = distortion not noticeable by an average observer looking at both side by side at 1:1.
// The tool is for measuring only and is not a site dependency; install it outside package.json:
//   npm install --prefix .stock/tools @nrs-binding/ssimulacra2@1.0.23
//
// --mode upload: what the dashboard makes of a new photo. For 10 originals from .stock/originals
// (fine fabric texture, room scenes, flat colour) and widths 480, 640, 800, 1200, the reference is a
// clean sharp (lanczos3) resize saved as PNG. The candidates are made in Chromium exactly as
// prepareImage() in components/admin/image-pipeline.ts does (createImageBitmap, largest width first,
// each next width drawn from the one before, imageSmoothingQuality "high", canvas.toBlob WebP) at
// quality 0.9 (today's start), 0.85, 0.82, 0.8, 0.78, 0.75 and 0.7, and scored against the reference.
// Each is also scored against the same canvas saved as lossless PNG ("compression only"): Chromium's
// resize is softer than lanczos3, so even a lossless canvas scores 67-91 against the clean reference;
// the compression-only score shows what the quality setting alone changes.
// --mode reencode: what re-encoding an existing library photo would give. The "existing" file is the
// q0.9 canvas encode; the candidates are sharp WebP re-encodes of it at its own width (quality 90 ... 70,
// effort 6), scored against the existing file.
// Prints per quality: lowest, 10th percentile and median score, total bytes and the saving.
// Temporary PNGs go to .stock/quality/ (git-ignored).
import * as pw from "@playwright/test";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const mode = opt("mode", "upload");
const out = opt("out");
if (!["upload", "reencode"].includes(mode)) {
  console.log("usage: node scripts/photo-quality.mjs --mode upload|reencode [--out file.json]");
  process.exit(2);
}
let getScore;
try {
  // The native binding itself (index.js), not the package's main.js: main.js loads its own copy of
  // sharp, and two copies of libvips in one process crash. Both inputs are PNGs made here.
  ({ getScore } = createRequire(path.resolve(".stock/tools/package.json"))("@nrs-binding/ssimulacra2/index.js"));
} catch {
  console.log("SSIMULACRA 2 is not installed. Run:\n  npm install --prefix .stock/tools @nrs-binding/ssimulacra2@1.0.23");
  process.exit(2);
}

const ORIGINALS = ".stock/originals";
const TMP = ".stock/quality";
mkdirSync(TMP, { recursive: true });
// Fine texture (damask, velvet, boucle, lace, a patterned wallpaper), room scenes, flat colour areas.
const SAMPLES = [
  ["cat-src-damask-a.jpg", "texture"],
  ["cat-src-velvet-green.jpg", "texture"],
  ["cat-src-boucle.jpg", "texture"],
  ["cat-src-lace-a.jpg", "texture"],
  ["cat-src-wp-willow.jpg", "texture"],
  ["about-hero.jpg", "room"],
  ["about-showroom.jpg", "room"],
  ["about-story.jpg", "room"],
  ["cat-src-linen-white.jpg", "flat"],
  ["cat-src-satin-pink.jpg", "flat"],
];
const WIDTHS = [1200, 800, 640, 480];
const CANVAS_Q = [0.9, 0.85, 0.82, 0.8, 0.78, 0.75, 0.7];
const SHARP_Q = [90, 85, 82, 80, 78, 75, 70];

// Chromium page that mirrors prepareImage(): returns every width at every quality, as base64 WebP.
const browser = await pw.chromium.launch();
const page = await browser.newPage();
await page.route("http://quality.local/**", (route) => {
  const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
  if (!name) return route.fulfill({ body: "<!doctype html><title>q</title>", contentType: "text/html" });
  return route.fulfill({ body: readFileSync(path.join(ORIGINALS, name)), contentType: "image/jpeg" });
});
await page.goto("http://quality.local/");

async function canvasEncodes(name, qualities) {
  return page.evaluate(
    async ({ name, widths, qualities }) => {
      const blob = await (await fetch(`/${encodeURIComponent(name)}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const toB64 = async (b) => {
        const bytes = new Uint8Array(await b.arrayBuffer());
        let s = "";
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(s);
      };
      const result = { width: bitmap.width, height: bitmap.height, files: [] };
      let source = bitmap;
      for (const width of widths.filter((w) => w <= bitmap.width)) {
        const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.imageSmoothingQuality = "high";
        context.drawImage(source, 0, 0, width, height);
        for (const q of qualities) {
          const b = await new Promise((r) => canvas.toBlob(r, "image/webp", q));
          result.files.push({ width, height, q, data: await toB64(b) });
        }
        // The same canvas without compression: the "compression only" reference.
        const png = await new Promise((r) => canvas.toBlob(r, "image/png"));
        result.files.push({ width, height, q: "png", data: await toB64(png) });
        source = canvas;
      }
      bitmap.close();
      return result;
    },
    { name, widths: WIDTHS, qualities },
  );
}

const toPng = (input, file) => sharp(input).removeAlpha().png().toFile(file);
const rows = [];
for (const [name, kind] of SAMPLES) {
  const stem = name.replace(/\.jpg$/, "");
  const made = await canvasEncodes(name, mode === "upload" ? CANVAS_Q : [0.9]);
  for (const width of WIDTHS) {
    const files = made.files.filter((f) => f.width === width && f.q !== "png");
    if (!files.length) continue;
    const height = files[0].height;
    let refPng;
    // Upload mode has a second reference: the same canvas saved losslessly. The browser's resize is
    // softer than lanczos3, which alone costs points against the clean reference at any quality; the
    // score against the lossless canvas is what the WebP quality setting itself changes.
    let canvasPng = null;
    let refBytes = null;
    const encodes = [];
    if (mode === "upload") {
      refPng = path.join(TMP, `${stem}-${width}-ref.png`);
      await sharp(path.join(ORIGINALS, name)).rotate().resize({ width, height, fit: "fill", kernel: "lanczos3" }).removeAlpha().png().toFile(refPng);
      canvasPng = path.join(TMP, `${stem}-${width}-canvas.png`);
      await toPng(Buffer.from(made.files.find((f) => f.width === width && f.q === "png").data, "base64"), canvasPng);
      for (const f of files) encodes.push({ q: f.q, buf: Buffer.from(f.data, "base64") });
    } else {
      const existing = Buffer.from(files[0].data, "base64");
      refBytes = existing.length;
      refPng = path.join(TMP, `${stem}-${width}-existing.png`);
      await toPng(existing, refPng);
      for (const q of SHARP_Q) encodes.push({ q, buf: await sharp(existing).webp({ quality: q, effort: 6 }).toBuffer() });
    }
    for (const e of encodes) {
      const candPng = path.join(TMP, `${stem}-${width}-cand.png`);
      await toPng(e.buf, candPng);
      const score = getScore(path.resolve(refPng), path.resolve(candPng));
      const compression = canvasPng ? Number(getScore(path.resolve(canvasPng), path.resolve(candPng)).toFixed(2)) : null;
      rows.push({ sample: name, kind, width, height, q: e.q, bytes: e.buf.length, existingBytes: refBytes, score: Number(score.toFixed(2)), compressionScore: compression });
    }
  }
  console.log(`  ${name} (${made.width}x${made.height}) done`);
}
await browser.close();

const qualities = mode === "upload" ? CANVAS_Q : SHARP_Q;
const pick = (sorted, f) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * f))];
const summary = qualities.map((q) => {
  const r = rows.filter((x) => x.q === q);
  const scores = r.map((x) => x.score).sort((a, b) => a - b);
  const worst = r.reduce((a, b) => (b.score < a.score ? b : a));
  const byWidth = Object.fromEntries(WIDTHS.map((w) => [w, Math.min(...r.filter((x) => x.width === w).map((x) => x.score))]));
  const compression = r.map((x) => x.compressionScore).filter((x) => x != null).sort((a, b) => a - b);
  const worstCompression = compression.length ? r.reduce((a, b) => (b.compressionScore < a.compressionScore ? b : a)) : null;
  return {
    q,
    n: r.length,
    min: scores[0],
    p10: pick(scores, 0.1),
    median: pick(scores, 0.5),
    bytes: r.reduce((s, x) => s + x.bytes, 0),
    worst: `${worst.sample} @${worst.width}`,
    minByWidth: byWidth,
    compression: compression.length ? { min: compression[0], p10: pick(compression, 0.1), median: pick(compression, 0.5), worst: `${worstCompression.sample} @${worstCompression.width}` } : null,
  };
});
const top = summary[0].bytes;
const existingTotal = mode === "reencode" ? rows.filter((x) => x.q === SHARP_Q[0]).reduce((s, x) => s + x.existingBytes, 0) : null;
console.log(`\nSSIMULACRA 2, mode ${mode} (${SAMPLES.length} samples x ${WIDTHS.length} widths; 90 = indistinguishable, 80 = not noticeable side by side)`);
if (existingTotal) console.log(`  existing files (canvas WebP 0.9): ${(existingTotal / 1024).toFixed(0)} KB`);
for (const s of summary) {
  const saving = ((1 - s.bytes / top) * 100).toFixed(1);
  const vsExisting = existingTotal ? `  vs existing ${((1 - s.bytes / existingTotal) * 100).toFixed(1)}%` : "";
  console.log(
    `  q ${String(s.q).padEnd(4)}  min ${s.min.toFixed(1).padStart(5)}  p10 ${s.p10.toFixed(1).padStart(5)}  median ${s.median.toFixed(1).padStart(5)}` +
      `  bytes ${String((s.bytes / 1024).toFixed(0)).padStart(6)} KB  saving vs first row ${saving.padStart(5)}%${vsExisting}  worst ${s.worst}` +
      `  min by width ${WIDTHS.map((w) => `${w}:${s.minByWidth[w].toFixed(1)}`).join(" ")}`,
  );
}
if (mode === "upload") {
  console.log("  compression only (each encode against the same canvas saved losslessly):");
  for (const s of summary)
    console.log(`  q ${String(s.q).padEnd(4)}  min ${s.compression.min.toFixed(1).padStart(5)}  p10 ${s.compression.p10.toFixed(1).padStart(5)}  median ${s.compression.median.toFixed(1).padStart(5)}  worst ${s.compression.worst}`);
}
if (out) {
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ mode, date: new Date().toISOString(), samples: SAMPLES, widths: WIDTHS, existingTotal, summary, rows }, null, 2));
  console.log(`written ${out}`);
}
process.exit(0);
