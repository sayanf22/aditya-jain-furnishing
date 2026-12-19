// Screenshots of one item's looks in the interactive room on the page, at 390 px (phone: touch, DPR 2)
// and 1440 px: the room section before, the frame about 45% into the first look's wipe, the room
// section after each look, a close-up of the item's box (components/home/room/layers.json) per look,
// and a montage of the close-ups. Prints the sideways overflow at 390 and 360 px and the computed
// style of every tap area (they must draw nothing).
//   BASE=http://localhost:8787 node scripts/room/shot-room.mjs <item> [look ...]   (default: every look)
//   -> .stock/room/<item>/page/<w>-before.png, <w>-<look>-mid.png, <w>-<look>.png, <w>-<look>-zoom.png, <w>-zooms.jpg
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = process.env.BASE ?? "http://localhost:8787";
const [ITEM, ...ASKED] = process.argv.slice(2);
if (!ITEM) throw new Error("usage: shot-room.mjs <item> [look ...]");
const STACK = JSON.parse(readFileSync("components/home/room/layers.json", "utf8"));
const OBJ = STACK.objects.find((o) => o.id === ITEM && o.kind === "item");
if (!OBJ) throw new Error(`no item ${ITEM} in layers.json`);
const [PW, PH] = STACK.photo;
const OUT = `.stock/room/${ITEM}/page`;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
for (const w of [390, 1440]) {
  const phone = w < 700;
  const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 120000 });
  const room = page.locator('section[aria-labelledby="room-title"]');
  await room.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelector("header")?.style.setProperty("visibility", "hidden"));
  const frame = room.locator(".room-frame");
  const scope = room.locator(`[data-element="${ITEM}"]`);
  if (!(await scope.count())) throw new Error(`the page does not list ${ITEM}`);
  const looks = await scope.locator('[role="radio"][data-look]').evaluateAll((els) => els.map((e) => e.dataset.look));
  const LOOKS = ASKED.length ? ASKED : looks;
  const name = (await room.locator(`[data-spot="${ITEM}"]`).getAttribute("aria-label")).split(":")[0];
  const press = (loc) => (phone ? loc.tap() : loc.click());
  const where = async () => {
    await frame.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    return frame.boundingBox();
  };
  const [x0, y0, x1, y1] = OBJ.box;
  const pad = 12;
  const zoom = async (file) => {
    const b = await where();
    const sx = b.width / PW, sy = b.height / PH;
    const cx0 = Math.max(0, x0 - pad), cy0 = Math.max(0, y0 - pad), cx1 = Math.min(PW, x1 + pad), cy1 = Math.min(PH, y1 + pad);
    await page.screenshot({ path: file, clip: { x: b.x + cx0 * sx, y: b.y + cy0 * sy, width: (cx1 - cx0) * sx, height: (cy1 - cy0) * sy } });
  };
  const shown = () => room.locator("img.room-layer").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity === "1").map((e) => e.dataset.edge ? `edge:${e.dataset.edge}` : `${e.dataset.item}:${e.dataset.layer}`).join(" "));

  await room.screenshot({ path: `${OUT}/${w}-before.png` });
  // Open the item in the panel with its arrows (a tap would change it).
  for (let n = 0; n < 8 && (await room.locator("h3").innerText()) !== name; n++) {
    await press(room.getByRole("button", { name: /^Next item: / }));
    await page.waitForTimeout(500);
  }
  const log = {};
  const zooms = [];
  for (const [i, key] of LOOKS.entries()) {
    const swatch = scope.locator(`[role="radio"][data-look="${key}"]`);
    await swatch.scrollIntoViewIfNeeded();
    await press(swatch);
    if (i === 0) {
      // About 45% into the wipe, once the layer has loaded and the wipe has started.
      const wipe = await page
        .waitForFunction((item) => {
          const e = document.querySelector(`img.room-layer-in[data-item="${item}"], img.room-layer-out[data-item="${item}"]`);
          return e ? parseFloat(getComputedStyle(e).getPropertyValue("--wipe")) || 1 : false;
        }, ITEM, { polling: "raf", timeout: 8000 })
        .then((h) => h.jsonValue())
        .catch(() => null);
      if (wipe) await page.waitForTimeout(wipe * 450);
      await frame.screenshot({ path: `${OUT}/${w}-${key}-mid.png` });
    }
    await page.waitForTimeout(1800);
    await room.screenshot({ path: `${OUT}/${w}-${key}.png` });
    await zoom(`${OUT}/${w}-${key}-zoom.png`);
    zooms.push(key);
    log[key] = {
      shown: await shown(),
      file: await room.locator(`img.room-layer[data-item="${ITEM}"][data-layer="${key}"]`).evaluate((e) => e.currentSrc.split("/").slice(-2).join("/")).catch(() => "own"),
    };
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const areas = await room.locator(".room-area").evaluateAll((els) => [
    ...new Set(els.map((e) => { const s = getComputedStyle(e); return `${e.dataset.area}: outline ${s.outlineStyle} / background ${s.backgroundColor} / box-shadow ${s.boxShadow} / tap ${s.webkitTapHighlightColor}`; })),
  ]);
  console.log(w, JSON.stringify({ log, overflow, areas }, null, 1));
  await ctx.close();

  // Montage of the close-ups, two columns, each labelled with its look.
  const tiles = await Promise.all(zooms.map(async (key) => {
    const img = sharp(`${OUT}/${w}-${key}-zoom.png`).resize({ width: 760 });
    const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="34"><rect width="100%" height="100%" fill="#fff"/><text x="10" y="24" font-family="Arial" font-size="20">${key}</text></svg>`);
    return sharp({ create: { width: info.width, height: info.height + 34, channels: 3, background: "#fff" } }).composite([{ input: label, top: 0, left: 0 }, { input: data, top: 34, left: 0 }]).png().toBuffer({ resolveWithObject: true });
  }));
  const tw = 760, th = Math.max(...tiles.map((t) => t.info.height));
  const cols = Math.min(2, tiles.length), rows = Math.ceil(tiles.length / cols);
  await sharp({ create: { width: cols * tw + (cols + 1) * 8, height: rows * th + (rows + 1) * 8, channels: 3, background: "#ddd" } })
    .composite(tiles.map((t, i) => ({ input: t.data, left: 8 + (i % cols) * (tw + 8), top: 8 + Math.floor(i / cols) * (th + 8) })))
    .jpeg({ quality: 88 })
    .toFile(`${OUT}/${w}-zooms.jpg`);
}

// Sideways overflow on a 360 px phone.
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 120000 });
  await page.locator('section[aria-labelledby="room-title"] .room-frame').scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  console.log(360, "overflow", await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
  await ctx.close();
}
await browser.close();
