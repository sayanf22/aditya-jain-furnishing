// Check of scripts/reencode-media.mjs and POST /api/admin/media/:id/replace on the LOCAL Worker:
//   node worker/dev/start.mjs
//   node scripts/reencode-check.mjs [base]
// Makes 3 library photos the old way (sharp WebP q90 at 480, 800, 1200 from .stock/originals), puts
// them on the curtains-blinds collection card, the first design of the design page and About "who we
// are", runs `reencode-media.mjs <base> --apply --limit 3` and checks: every place now uses a new key,
// the old library rows and /m/ files are gone, the new files answer 200, are smaller at the same
// widths and include 640, the logged scores are >= 80, and in a fresh browser at 1440 and 390 px every
// <img> on /, /about and the design page loads and the changed places show the new photo. Then it puts
// every place back and deletes the test photos. It clears the local sign-in tables (--local only).
// Needs SSIMULACRA 2 (see reencode-media.mjs) and the demo content.
import * as pw from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { findDesignPage } from "./find-design-page.mjs";

const BASE = (process.argv[2] ?? "http://localhost:8787").replace(/\/$/, "");
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error("reencode-check runs against the local Worker only.");
  process.exit(2);
}
// Originals the re-encode rule takes with room to spare (made with these steps first: Q85 scores 84.7,
// 85.2 and 84.8 against the q90 file, Q80 still 80.5-81.0): a wallpaper, a damask and a room scene.
// 36 of 97 stock photos would be kept unchanged by the rule (fine pile, cushions, sheers, wallpapers).
const ORIGINALS = ["gal-wallpaper-trellis.jpg", "cat-src-damask-a.jpg", "about-hero.jpg"];
const LOG = path.resolve(".stock/reencode/check-log.json");

const results = [];
const ok = (name, pass, detail = "") => {
  results.push(Boolean(pass));
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? `  -> ${detail}` : ""}`);
};
const vars = Object.fromEntries(
  readFileSync(".dev.vars", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);

// ----- dashboard API as the local owner
let cookie = "";
let csrf = "";
async function api(method, p, body) {
  const headers = { "CF-Connecting-IP": "10.96.0.1" };
  if (cookie) headers.Cookie = cookie;
  if (method !== "GET") {
    headers.Origin = BASE;
    headers["Sec-Fetch-Site"] = "same-origin";
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(`${BASE}/api/admin${p}`, { method, headers, body: payload });
      break;
    } catch (e) {
      // The local Worker sometimes drops the first connection after `wrangler d1 execute --local`.
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set[0].split(";")[0];
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: res.status, data, text: text.slice(0, 300) };
}
async function signIn() {
  cookie = "";
  csrf = "";
  execFileSync("npx", ["wrangler", "d1", "execute", "AUTH_DB", "--local", "--command", "\"DELETE FROM sessions; DELETE FROM login_attempts; DELETE FROM admin_users;\""], { stdio: ["ignore", "ignore", "inherit"], shell: true });
  await api("POST", "/auth/setup", { setupCode: vars.SETUP_CODE, email: "owner@example.com", password: "another long passphrase 2" });
  csrf = (await api("GET", "/me")).data?.csrf ?? "";
  if (!csrf) throw new Error("could not sign in to the local Worker");
}
const status = async (url) => (await fetch(`${BASE}${url}`)).status;
const fileBytes = async (url) => {
  const r = await fetch(`${BASE}${url}`);
  return r.status === 200 ? (await r.arrayBuffer()).byteLength : -1;
};

await signIn();

// ----- places and what they hold now
const catalogue = (await api("GET", "/catalogue")).data;
const cat = catalogue.categories.find((c) => c.slug === "curtains-blinds");
const designPage = await findDesignPage(BASE);
const designHtml = await (await fetch(`${BASE}${designPage}`)).text();
const designId = Number(/data-live="p(\d+)"/.exec(designHtml)?.[1] ?? 0);
const design = (await api("GET", `/products/${designId}`)).data;
const story = (await api("GET", "/site/images")).data.slots.find((s) => s.slot === "about.story");
if (!cat || !design?.images || !story) {
  console.log("FAIL  setup: the demo content is missing (npm run db:seed:demo, rebuild)");
  process.exit(1);
}
const start = { card: cat.imageKey, images: design.images.map((i) => ({ mediaKey: i.mediaKey, ...(i.alt ? { alt: i.alt } : {}) })), story: story.mediaKey, storyAlt: story.alt };

// ----- three photos made the old way
const oldPhotos = [];
for (const [i, name] of ORIGINALS.entries()) {
  const src = path.join(".stock/originals", name);
  const form = new FormData();
  let size = null;
  let bytes = 0;
  for (const width of [480, 800, 1200]) {
    const { data, info } = await sharp(src).rotate().resize({ width, kernel: "lanczos3" }).webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    form.set(`w${width}`, new Blob([data], { type: "image/webp" }), `w${width}.webp`);
    size = info;
    bytes += data.length;
  }
  form.set("meta", JSON.stringify({ label: `Reencode check ${i + 1}`, alt: `Reencode check photo ${i + 1}`, width: size.width, height: size.height }));
  const r = await api("POST", "/media", form);
  ok(`setup: old-style photo ${i + 1} (${name}) uploaded`, r.status === 201 || r.status === 200, r.text);
  oldPhotos.push({ ...r.data, sentBytes: bytes });
}
const [forCard, forDesign, forStory] = oldPhotos;
let r = await api("PATCH", `/categories/${cat.id}`, { imageKey: forCard.key });
ok("setup: photo 1 is the curtains-blinds card", r.status === 200, r.text);
r = await api("PUT", `/products/${design.id}/images`, { images: [{ mediaKey: forDesign.key }, ...start.images.filter((i) => i.mediaKey !== forDesign.key)] });
ok("setup: photo 2 is the design's main photo (its other photos kept)", r.status === 200, r.text);
r = await api("PUT", "/site/images/about.story", { mediaKey: forStory.key });
ok("setup: photo 3 is About: who we are", r.status === 200, r.text);
await api("POST", "/live/refresh");

// ----- the re-encode run (a child process, as the owner would run it)
mkdirSync(path.dirname(LOG), { recursive: true });
if (existsSync(LOG)) rmSync(LOG);
let runOk = true;
try {
  const out = execFileSync(process.execPath, ["scripts/reencode-media.mjs", BASE, "--apply", "--limit", "3", "--log", LOG], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  console.log(out.trimEnd().split("\n").map((l) => `      ${l}`).join("\n"));
} catch (e) {
  runOk = false;
  console.log(String(e.stdout ?? e.message));
}
ok("reencode-media --apply finished without errors", runOk);
// The child signed in afresh, which ended this session.
await signIn();

const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : [];
const entryFor = (p) => log.find((e) => e.key === p.key && e.done);
ok("the log covers exactly the three test photos", oldPhotos.every((p) => entryFor(p)?.action === "replaced") && log.length === 3, JSON.stringify(log.map((e) => [e.key, e.action])));
ok("logged scores are all >= 80", log.length === 3 && log.every((e) => e.score >= 80), JSON.stringify(log.map((e) => e.score)));

const now = {
  card: (await api("GET", "/catalogue")).data.categories.find((c) => c.id === cat.id)?.imageKey,
  design: (await api("GET", `/products/${design.id}`)).data.images,
  story: (await api("GET", "/site/images")).data.slots.find((s) => s.slot === "about.story")?.mediaKey,
};
const newKey = (p) => entryFor(p)?.newKey;
ok("collection card uses the new key", newKey(forCard) && now.card === newKey(forCard), `${now.card} vs ${newKey(forCard)}`);
ok("design main photo uses the new key, its other photos unchanged", newKey(forDesign) && now.design[0]?.mediaKey === newKey(forDesign) && now.design.slice(1).map((i) => i.mediaKey).join() === start.images.filter((i) => i.mediaKey !== forDesign.key).map((i) => i.mediaKey).join(), JSON.stringify(now.design.map((i) => i.mediaKey)));
ok("About: who we are uses the new key", newKey(forStory) && now.story === newKey(forStory), `${now.story}`);

const library = [];
for (const p of oldPhotos) library.push(...((await api("GET", `/media?q=${encodeURIComponent(p.label)}`)).data?.items ?? []));
ok("the old library rows are gone", oldPhotos.every((p) => !library.some((m) => m.id === p.id)), JSON.stringify(library.map((m) => [m.id, m.key])));
let oldFiles404 = true;
for (const p of oldPhotos) for (const w of p.widths) if ((await status(`/${p.key}-${w}.webp`)) !== 404) oldFiles404 = false;
ok("the old /m/ files answer 404", oldFiles404);
for (const p of oldPhotos) {
  const fresh = library.find((m) => m.key === newKey(p));
  let sameWidths = 0;
  let all200 = !!fresh;
  for (const w of fresh?.widths ?? []) {
    const n = await fileBytes(`/${fresh.key}-${w}.webp`);
    if (n < 0) all200 = false;
    if (p.widths.includes(w)) sameWidths += Math.max(0, n);
  }
  ok(`${p.label}: new files answer 200 and include 640`, all200 && fresh.widths.join() === "480,640,800,1200", JSON.stringify(fresh?.widths));
  ok(`${p.label}: smaller at the same widths (${(p.sentBytes / 1024).toFixed(0)} -> ${(sameWidths / 1024).toFixed(0)} KB)`, sameWidths > 0 && sameWidths < p.sentBytes);
  ok(`${p.label}: same shape, label and description kept`, fresh && Math.abs(fresh.width / fresh.height - p.width / p.height) < 0.02 * (p.width / p.height) && fresh.label === p.label && fresh.alt === p.alt, JSON.stringify(fresh));
}

// ----- public pages in a fresh visitor browser
const hashOf = (key) => (key ?? "").slice(2);
const checks = [
  ["/", `c${cat.id}`, newKey(forCard)],
  ["/about", "site:about.story", newKey(forStory)],
  [designPage, `p${design.id}`, newKey(forDesign)],
];
const browser = await pw.chromium.launch();
for (const vp of [{ name: "1440", viewport: { width: 1440, height: 900 } }, { name: "390", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }]) {
  for (const [url, place, key] of checks) {
    const context = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.deviceScaleFactor ?? 1, isMobile: vp.isMobile ?? false, hasTouch: vp.hasTouch ?? false });
    const page = await context.newPage();
    await page.goto(`${BASE}${url}`, { waitUntil: "load" });
    // Load every photo now, lazy ones included, then read what each one got.
    const imgs = await page.evaluate(async () => {
      const list = [...document.images].filter((img) => img.getAttribute("src") || img.getAttribute("srcset"));
      for (const img of list) img.loading = "eager";
      await Promise.all(list.map((img) => (img.complete ? null : new Promise((res) => { img.addEventListener("load", res, { once: true }); img.addEventListener("error", res, { once: true }); setTimeout(res, 15000); }))));
      return list.map((img) => ({ live: img.dataset.live ?? null, src: img.currentSrc || img.src, natural: img.naturalWidth }));
    });
    const broken = imgs.filter((i) => !(i.natural > 0));
    ok(`[${vp.name}] ${url}: all ${imgs.length} photos load`, imgs.length > 0 && broken.length === 0, JSON.stringify(broken.slice(0, 4)));
    const placed = imgs.filter((i) => i.live === place);
    ok(`[${vp.name}] ${url}: ${place} shows the new photo`, placed.length > 0 && placed.every((i) => i.src.includes(hashOf(key))), JSON.stringify(placed));
    const oldHashes = oldPhotos.map((p) => hashOf(p.key));
    ok(`[${vp.name}] ${url}: no old photo is requested`, !imgs.some((i) => oldHashes.some((h) => i.src.includes(h))));
    await context.close();
  }
}
await browser.close();

// ----- put everything back
await api("PATCH", `/categories/${cat.id}`, { imageKey: start.card });
await api("PUT", `/products/${design.id}/images`, { images: start.images });
await api("PUT", "/site/images/about.story", start.story ? { mediaKey: start.story, alt: start.storyAlt } : { mediaKey: null });
const left = [];
for (const p of oldPhotos) left.push(...((await api("GET", `/media?q=${encodeURIComponent(p.label)}`)).data?.items ?? []));
for (const m of left) await api("DELETE", `/media/${m.id}`);
await api("POST", "/live/refresh");
const back = {
  card: (await api("GET", "/catalogue")).data.categories.find((c) => c.id === cat.id)?.imageKey,
  images: (await api("GET", `/products/${design.id}`)).data.images.map((i) => i.mediaKey).join(),
  story: (await api("GET", "/site/images")).data.slots.find((s) => s.slot === "about.story")?.mediaKey,
};
let remaining = 0;
for (const p of oldPhotos) remaining += ((await api("GET", `/media?q=${encodeURIComponent(p.label)}`)).data?.items ?? []).length;
ok("cleanup: every place is back and the test photos are deleted", back.card === start.card && back.images === start.images.map((i) => i.mediaKey).join() && back.story === start.story && remaining === 0, JSON.stringify({ back, remaining }));

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
