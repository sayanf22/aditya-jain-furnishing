// Browser check: a photo saved in the dashboard shows on the website at once, with no rebuild
// (lib/live-images.ts). Runs against the LOCAL Worker only and needs the demo content:
//   npm run db:seed:demo, npm run build, npx opennextjs-cloudflare populateCache local
//   node worker/dev/start.mjs
//   node scripts/live-images-check.mjs [base]
//
// For a collection card, a type, a design and two site places it uses the dashboard like the owner
// (upload or pick a photo, Remove, Hide default, Use default, then Save) and loads the public pages
// in a fresh visitor browser each time (nothing cached). Each time it checks that the place shows the
// right photo straight away, that the old photo or the default is never requested, that the page's
// scripts do not put the old photo back, the headers (no-cache, no stale 304) and the page markup.
// The whole flow runs on a 1440 px desktop and on a 390 px phone. It clears the local sign-in tables
// (--local only) and puts every photo it changed back at the end.
import * as pw from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE = (process.argv[2] ?? process.env.BASE ?? "http://localhost:8787").replace(/\/$/, "");
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error("live-images-check runs against the local Worker only.");
  process.exit(2);
}
const vars = Object.fromEntries(
  readFileSync(".dev.vars", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const EMAIL = "owner@example.com";
const PASSWORD = "correct horse battery 1";
const FILE_CARD = resolve("public/demo/about-band-1600.webp");
const FILE_DESIGN = resolve("public/demo/about-showroom-1080.webp");
const FILE_STORY = resolve("public/demo/contact-hero-1080.webp");
const LEAF = "/collection/curtains-blinds/curtains/sheer/organza";

const results = [];
let current = "";
const ok = (name, pass, detail = "") => {
  results.push({ vp: current, name, pass: Boolean(pass) });
  console.log(`${pass ? "PASS" : "FAIL"}  [${current}] ${name}${!pass && detail ? `  -> ${detail}` : ""}`);
};
function d1(db, sql) {
  execFileSync("npx", ["wrangler", "d1", "execute", db, "--local", "--command", `"${sql}"`], { stdio: ["ignore", "ignore", "inherit"], shell: true });
}
const resetAuth = () => d1("AUTH_DB", "DELETE FROM sessions; DELETE FROM login_attempts; DELETE FROM admin_users;");
const baseOf = (src) => /\/(m\/[0-9a-f]{16}|demo\/[A-Za-z0-9._-]+?)-\d+\.webp/.exec(src ?? "")?.[0].replace(/-\d+\.webp$/, "") ?? null;
const keyBase = (key) => (key && key !== "none" ? `/${key}` : null);

// ------------------------------------------------------------------ dashboard
async function papi(page, method, path, body) {
  return page.evaluate(
    async ({ method, path, body }) => {
      const me = await (await fetch("/api/admin/me")).json();
      const headers = {};
      if (method !== "GET") {
        headers["X-CSRF-Token"] = me.csrf;
        if (body !== undefined) headers["Content-Type"] = "application/json";
      }
      const res = await fetch(`/api/admin${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      let data = null;
      try {
        data = await res.json();
      } catch {
        /* empty */
      }
      // Like the dashboard: after a photo change, put the photos on the website (own request).
      if (method !== "GET" && /^\/(categories|subcategories|products|site\/images)(\/|$)/.test(path)) {
        await fetch("/api/admin/live/refresh", { method: "POST", headers: { "X-CSRF-Token": me.csrf } });
      }
      return { status: res.status, data };
    },
    { method, path, body },
  );
}
const dialog = (page) => page.locator("dialog[open]").last();
const openDialogs = (page) => page.locator("dialog[open]").count();
/** Waits until fewer dialogs are open than `n` (a sheet or picker closed). */
const dialogClosed = (page, n, timeout = 20000) => page.waitForFunction((k) => document.querySelectorAll("dialog[open]").length < k, n, { timeout });
const exactName = (name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

async function openCollectionRow(page, name) {
  await page.goto(`${BASE}/admin/collections`);
  const row = page.locator(".a-row__main", { has: page.locator(".a-row__name", { hasText: exactName(name) }) }).first();
  await row.waitFor({ timeout: 15000 });
  await row.click();
  await dialog(page).waitFor();
  return dialog(page);
}
/** Saves the open sheet. It closes only once the save went through (the photo is then live). */
async function saveSheet(page, sheet) {
  const n = await openDialogs(page);
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await dialogClosed(page, n);
  ok("the sheet saved and closed, with a Saved message", await page.locator(".a-toast", { hasText: "Saved" }).last().isVisible());
}
/** Presses Save on the Site page's save bar; the bar goes away once the save went through. */
async function saveBar(page) {
  await page.locator(".a-savebar").getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".a-savebar.is-visible").waitFor({ state: "hidden", timeout: 20000 });
  // The message comes after the photos were put on the website (own request), so wait for it.
  const siteToast = page.locator(".a-toast", { hasText: "Saved" }).last();
  await siteToast.waitFor({ timeout: 15000 }).catch(() => {});
  ok("the Site page saved, with a Saved message", await siteToast.isVisible());
}
/** Uploads a file in the open photo picker; a single-photo picker hands it back and closes by itself. */
async function uploadInPicker(page, file) {
  const n = await openDialogs(page);
  await dialog(page).locator('input[type="file"]').setInputFiles(file);
  await dialogClosed(page, n, 60000);
}
const uploaded = new Set();

// ------------------------------------------------------------------ visitor
/**
 * Loads `path` in a fresh visitor browser (or `reuse`) and checks the photo of `place`.
 * expect: { base } for a photo, { none: true } for no photo. `never`: URL bases that must not be requested.
 */
async function visit(browser, vp, label, path, place, expect, { never = [], reuse = null, keepOpen = false, extra } = {}) {
  const ctx = reuse ?? (await browser.newContext(vp.context));
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const requests = [];
  const problems = [];
  const onRequest = (r) => requests.push(r.url());
  page.on("request", onRequest);
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const res = await page.goto(`${BASE}${path}`, { waitUntil: "load" });
  const sel = `img[data-live="${place}"]`;
  const img = page.locator(sel).first();
  await img.waitFor({ state: "attached", timeout: 10000 });
  // Bring it into view so the lazy photo loads (or would load, if it were the old one).
  await img.evaluate((el) => (el.closest("[data-live-empty], .img-reveal, .cat-card, .product-frame") ?? el.parentElement).scrollIntoView({ block: "center", inline: "center" }));
  const read = () =>
    img.evaluate((el) => ({ hidden: el.hidden, src: el.getAttribute("src"), srcset: el.getAttribute("srcset"), current: el.currentSrc, complete: el.complete, natural: el.naturalWidth }));
  if (expect.base) {
    await page
      .waitForFunction((s) => {
        const el = document.querySelector(s);
        return el && el.complete && el.naturalWidth > 0;
      }, sel, { timeout: 15000 })
      .catch(() => {});
  }
  const first = await read();
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(500);
  const later = await read();
  const tag = `${label}: ${path}`;
  ok(`${tag} answers 200 with no-cache`, res.status() === 200 && /no-cache/.test(res.headers()["cache-control"] ?? ""), `${res.status()} ${res.headers()["cache-control"]}`);
  if (expect.base) {
    const good = (s) => !s.hidden && (s.srcset ?? "").includes(expect.base) && (s.current ?? "").includes(expect.base) && s.natural > 0;
    ok(`${tag} shows ${expect.base} at once`, good(first), JSON.stringify(first));
    ok(`${tag} still shows it after the page's scripts ran`, good(later), JSON.stringify(later));
  } else {
    const none = (s) => s.hidden && !s.src && !s.srcset;
    ok(`${tag} shows no photo`, none(first), JSON.stringify(first));
    ok(`${tag} still shows no photo after the page's scripts ran`, none(later), JSON.stringify(later));
  }
  for (const base of never.filter(Boolean)) {
    // Only meaningful when nothing else on the page uses that photo.
    const elsewhere = await page.evaluate((b) => [...document.querySelectorAll("img")].some((el) => (el.getAttribute("src") ?? "").includes(b) || (el.getAttribute("srcset") ?? "").includes(b)), base);
    if (elsewhere) continue;
    const hits = requests.filter((u) => u.includes(base));
    ok(`${tag} never requests ${base}`, hits.length === 0, hits.join(", "));
  }
  if (extra) await extra(page);
  const csp = await page.evaluate(() => window.__csp ?? []);
  ok(`${tag} has no console errors and no CSP violations`, problems.length === 0 && csp.length === 0, [...problems, ...csp].join(" | "));
  page.off("request", onRequest);
  if (!keepOpen && !reuse) await ctx.close();
  return { ctx, page };
}

/** The raw HTML as the Worker sends it (no browser). */
async function rawHtml(path, headers = {}) {
  const res = await fetch(`${BASE}${path}`, { headers });
  return { res, html: res.status === 200 ? await res.text() : "" };
}
const imgTag = (html, place) => new RegExp(`<img[^>]*data-live="${place}"[^>]*>`).exec(html)?.[0] ?? "";

// ------------------------------------------------------------------ the flow
async function run(browser, vp) {
  current = vp.name;
  resetAuth();
  const ctx = await browser.newContext({ ...vp.context, extraHTTPHeaders: { "CF-Connecting-IP": vp.ip } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin/setup`);
  await page.getByLabel("Setup code").fill(vars.SETUP_CODE);
  await page.getByLabel("Your name").fill("Owner");
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="new-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/admin\/?$/, { timeout: 15000 });

  // ---- targets, read from the dashboard API
  const catalogue = (await papi(page, "GET", "/catalogue")).data;
  const cat = catalogue?.categories?.find((c) => c.slug === "curtains-blinds");
  const type = cat?.children?.find((s) => s.imageKey === null && s.visible);
  const leafHtml = (await rawHtml(LEAF)).html;
  const designId = Number(/data-live="p(\d+)"/.exec(leafHtml)?.[1] ?? 0);
  const design = designId ? (await papi(page, "GET", `/products/${designId}`)).data : null;
  const slots = (await papi(page, "GET", "/site/images")).data?.slots ?? [];
  if (!cat || !type || !design?.images?.length || slots.length < 4) {
    console.error("The demo content is missing: run npm run db:seed:demo, rebuild and populate the cache first.");
    process.exit(2);
  }
  const start = { card: cat.imageKey, type: type.imageKey, sites: Object.fromEntries(slots.map((s) => [s.slot, s.mediaKey])) };
  const designImages = design.images.map((i) => ({ key: i.mediaKey, width: i.width, height: i.height, alt: i.alt, position: i.position }));
  // Start from the defaults, so an earlier run cannot leave a photo that matches.
  if (start.card !== null) await papi(page, "PATCH", `/categories/${cat.id}`, { imageKey: null });
  for (const s of ["about.story", "contact.showroom"]) if (start.sites[s] !== null) await papi(page, "PUT", `/site/images/${s}`, { mediaKey: null });
  const C = `c${cat.id}`;
  const S = `s${type.id}`;
  const P = `p${design.id}`;
  const DEFAULT_CARD = "/demo/cat-curtains";
  // No photo changes since the build: pages are sent exactly as built (with an ETag a browser can keep).
  d1("DB", "DELETE FROM live_images");
  execFileSync("npx", ["wrangler", "r2", "object", "delete", "delta-furnishings-media/live/images.json", "--local"], { stdio: "ignore", shell: true });

  // A visitor who has been on the Home page before: their browser keeps a copy of it.
  const regular = await browser.newContext(vp.context);
  await visit(browser, vp, "before (regular visitor)", "/", C, { base: DEFAULT_CARD }, { reuse: regular });
  const etagBefore = (await fetch(`${BASE}/`)).headers.get("etag");

  // ---- a. collection card: upload, Save
  let sheet = await openCollectionRow(page, cat.name);
  await sheet.getByRole("button", { name: "Replace", exact: true }).click();
  await uploadInPicker(page, FILE_CARD);
  await saveSheet(page, sheet);
  const cardKey = (await papi(page, "GET", "/catalogue")).data.categories.find((c) => c.id === cat.id).imageKey;
  ok("card: the upload is saved", /^m\/[0-9a-f]{16}$/.test(cardKey ?? ""), cardKey);
  uploaded.add(cardKey);
  const CARD = keyBase(cardKey);
  await visit(browser, vp, "card", "/", C, { base: CARD }, { never: [DEFAULT_CARD] });
  await visit(browser, vp, "card", "/about", C, { base: CARD }, { never: [DEFAULT_CARD] });
  await visit(browser, vp, "card", "/collection", C, { base: CARD }, { never: [DEFAULT_CARD] });
  await visit(browser, vp, "card (regular visitor, same browser)", "/", C, { base: CARD }, { reuse: regular, never: [DEFAULT_CARD] });
  await regular.close();

  // ---- b. client navigation keeps the new photo
  const nav = await visit(browser, vp, "card", "/about", C, { base: CARD }, { keepOpen: true });
  if (vp.phone) {
    await nav.page.getByRole("button", { name: "Open menu" }).click();
    await nav.page.locator('nav[aria-label="Mobile"] a[href="/collection"]').click();
  } else {
    await nav.page.locator('nav[aria-label="Main"] a[href="/collection"]').click();
  }
  await nav.page.waitForURL(/\/collection$/, { timeout: 15000 });
  const navImg = nav.page.locator(`img[data-live="${C}"]`).first();
  await navImg.waitFor({ state: "attached", timeout: 10000 });
  await navImg.scrollIntoViewIfNeeded().catch(() => {});
  await nav.page.waitForTimeout(800);
  const navSet = await navImg.getAttribute("srcset");
  ok("card: after a click to /collection (client navigation) the card shows the new photo", (navSet ?? "").includes(CARD) && !(await navImg.evaluate((el) => el.hidden)), navSet);
  await nav.ctx.close();

  // ---- g. HTTP level, while photos differ from the build
  {
    const { res, html } = await rawHtml("/");
    ok("http: page HTML is no-cache and has no ETag while photos changed", /no-cache/.test(res.headers.get("cache-control") ?? "") && !res.headers.get("etag"), `${res.headers.get("cache-control")} ${res.headers.get("etag")}`);
    ok("http: the card <img> in the HTML already has the new photo", imgTag(html, C).includes(CARD), imgTag(html, C));
    const counts = [...html.matchAll(/<img[^>]*data-live=[^>]*>/g)].map((m) => (m[0].match(/\ssrcset=/gi) ?? []).length);
    ok("http: every live <img> has at most one srcset attribute", counts.length > 0 && counts.every((n) => n <= 1), counts.join(","));
    const block = /<script type="application\/json" id="live-images">([\s\S]*?)<\/script>/.exec(html)?.[1];
    ok("http: the live photo list is in the page, with no raw '<'", block !== undefined && !block.includes("<"), String(block?.slice(0, 80)));
    if (etagBefore) {
      const again = await fetch(`${BASE}/`, { headers: { "If-None-Match": etagBefore } });
      const text = again.status === 200 ? await again.text() : "";
      ok("http: a browser copy from before the change gets the full new page, not a 304", again.status === 200 && imgTag(text, C).includes(CARD), String(again.status));
    }
  }

  // ---- d. type: pick a library photo, then Remove
  const typePage = `/collection/${cat.slug}`;
  const typeBefore = baseOf(imgTag((await rawHtml(typePage)).html, S).match(/src="([^"]+)"/)?.[1]);
  sheet = await openCollectionRow(page, type.name);
  await sheet.getByRole("button", { name: /^(Add|Replace)$/ }).click();
  const hash = cardKey.slice(2);
  const tile = dialog(page).locator(".a-media", { has: page.locator(`img[src*="${hash}"]`) }).first();
  await tile.waitFor({ timeout: 15000 });
  const pickers = await openDialogs(page);
  await tile.click();
  await dialogClosed(page, pickers);
  await saveSheet(page, sheet);
  await visit(browser, vp, "type", typePage, S, { base: CARD }, { never: [typeBefore] });
  sheet = await openCollectionRow(page, type.name);
  await sheet.getByRole("button", { name: "Remove Photo" }).click();
  await saveSheet(page, sheet);
  await visit(browser, vp, "type removed", typePage, S, typeBefore ? { base: typeBefore } : { none: true }, { never: [CARD] });

  // ---- c. card: Remove (default back), Hide default (no photo), Use default
  sheet = await openCollectionRow(page, cat.name);
  await sheet.getByRole("button", { name: "Remove Card photo" }).click();
  await saveSheet(page, sheet);
  await visit(browser, vp, "card removed", "/", C, { base: DEFAULT_CARD }, { never: [CARD] });
  sheet = await openCollectionRow(page, cat.name);
  await sheet.getByRole("button", { name: "Hide the default Card photo" }).click();
  await saveSheet(page, sheet);
  await visit(browser, vp, "card hidden", "/", C, { none: true }, {
    never: [DEFAULT_CARD, CARD],
    extra: async (p) => {
      const bg = await p.locator(`img[data-live="${C}"]`).first().evaluate((el) => getComputedStyle(el.closest(".cat-card")).backgroundColor);
      ok("card hidden: the card is dark with no photo", bg === "rgb(46, 46, 46)", bg);
    },
  });
  await visit(browser, vp, "card hidden", "/collection", C, { none: true }, {
    never: [DEFAULT_CARD],
    extra: async (p) => ok("card hidden: /collection shows the placeholder", await p.locator(`[data-live-empty="${C}"]`).first().isVisible()),
  });
  sheet = await openCollectionRow(page, cat.name);
  await sheet.getByRole("button", { name: "Use the default Card photo" }).click();
  await saveSheet(page, sheet);
  await visit(browser, vp, "card default again", "/", C, { base: DEFAULT_CARD });

  // ---- e. design: replace the main photo with an upload (4:3, so it sits whole over a blurred copy)
  const designBefore = keyBase(designImages[0].key);
  await page.goto(`${BASE}/admin/designs`);
  await page.getByLabel("Search designs").fill(design.name);
  const designRow = page.locator(".a-row__main", { has: page.locator(".a-row__name", { hasText: exactName(design.name) }) }).first();
  await designRow.waitFor({ timeout: 15000 });
  await designRow.click();
  sheet = dialog(page);
  await sheet.getByRole("button", { name: "Replace photo" }).first().click();
  await uploadInPicker(page, FILE_DESIGN);
  await saveSheet(page, sheet);
  const designKey = (await papi(page, "GET", `/products/${design.id}`)).data.images[0].mediaKey;
  ok("design: the upload is saved as the main photo", /^m\//.test(designKey), designKey);
  uploaded.add(designKey);
  const DESIGN = keyBase(designKey);
  await visit(browser, vp, "design", LEAF, P, { base: DESIGN }, {
    never: [designBefore],
    extra: async (p) => {
      const fit = await p.locator(`img[data-live="${P}"]`).first().getAttribute("data-fit");
      ok("design: a 4:3 photo is shown whole (data-fit contain)", fit === "contain", fit);
      const fitCss = await p.locator(`img[data-live="${P}"]`).first().evaluate((el) => getComputedStyle(el).objectFit);
      ok("design: the photo is not cropped (object-fit contain)", fitCss === "contain", fitCss);
      const bg = await p.locator(`img[data-live-bg="${P}"]`).first().evaluate((el) => ({ hidden: el.hidden, src: el.getAttribute("src") }));
      ok("design: the blurred copy behind it shows the new photo", !bg.hidden && (bg.src ?? "").includes(DESIGN), JSON.stringify(bg));
      await p.locator(`img[data-live="${P}"]`).first().locator("xpath=ancestor::button[1]").click();
      const viewer = p.locator(`dialog[open] img[data-live="${P}"]`);
      await viewer.waitFor({ timeout: 8000 });
      await p.waitForFunction((s) => {
        const el = document.querySelector(s);
        return el && el.complete && el.naturalWidth > 0;
      }, `dialog[open] img[data-live="${P}"]`, { timeout: 15000 }).catch(() => {});
      const current = await viewer.evaluate((el) => el.currentSrc);
      ok("design: the viewer shows the same new photo", current.includes(DESIGN), current);
    },
  });
  // ---- e2. design: remove every photo. It must show its type's photo (the default), never an empty frame.
  const sheerTypes = cat.children.find((s) => s.slug === "curtains")?.children.find((s) => s.slug === "sheer");
  const organza = sheerTypes?.children.find((s) => s.slug === "organza");
  const cleared = await papi(page, "PUT", `/products/${design.id}/images`, { images: [] });
  ok("design: all photos can be removed", cleared.status === 200, String(cleared.status));
  await papi(page, "POST", "/live/refresh");
  const typeHere = baseOf(imgTag((await rawHtml("/collection/curtains-blinds/curtains/sheer")).html, `s${organza?.id}`).match(/src="([^"]+)"/)?.[1]);
  ok("design: its type has a photo to fall back on", !!typeHere, String(typeHere));
  if (typeHere) await visit(browser, vp, "design with no photo (type photo shows)", LEAF, P, { base: typeHere }, { never: [DESIGN] });
  // Put the design's photos back as they were (straight in the local database: a sample photo has no
  // library row), then let any photo save refresh the live list.
  d1(
    "DB",
    `DELETE FROM product_images WHERE product_id = ${design.id}; ` +
      designImages
        .map((i) => `INSERT INTO product_images (product_id, image_key, width, height, alt, position) VALUES (${design.id}, '${i.key}', ${i.width}, ${i.height}, ${i.alt === null ? "NULL" : `'${String(i.alt).replace(/'/g, "''")}'`}, ${i.position})`)
        .join("; "),
  );
  await papi(page, "PATCH", `/categories/${cat.id}`, { imageKey: null });
  await visit(browser, vp, "design restored", LEAF, P, { base: designBefore }, { never: [DESIGN] });

  // ---- f. site places
  await page.goto(`${BASE}/admin/site`);
  const storyRow = page.locator("li.a-row--slot", { hasText: "About: who we are" });
  await storyRow.getByRole("button", { name: "Replace" }).click();
  await uploadInPicker(page, FILE_STORY);
  await saveBar(page);
  const storyKey = (await papi(page, "GET", "/site/images")).data.slots.find((s) => s.slot === "about.story").mediaKey;
  ok("site: the about.story upload is saved", /^m\//.test(storyKey ?? ""), storyKey);
  uploaded.add(storyKey);
  const STORY = keyBase(storyKey);
  await visit(browser, vp, "site about.story", "/about", "site:about.story", { base: STORY }, { never: ["/demo/about-story"] });
  await page.getByRole("button", { name: "Remove your photo from About: who we are. The default returns." }).click();
  await saveBar(page);
  await visit(browser, vp, "site about.story removed", "/about", "site:about.story", { base: "/demo/about-story" }, { never: [STORY] });

  await page.getByRole("button", { name: "Hide the default photo on Contact: showroom card" }).click();
  await saveBar(page);
  await visit(browser, vp, "site contact.showroom hidden", "/contact", "site:contact.showroom", { none: true }, {
    never: ["/demo/about-showroom"],
    extra: async (p) => {
      const shown = await p.locator('[data-live-empty="site:contact.showroom"]').first().evaluate((el) => getComputedStyle(el.parentElement).display);
      ok("site contact.showroom hidden: the photo area is left out", shown === "none", shown);
    },
  });
  await page.getByRole("button", { name: "Use the default photo on Contact: showroom card" }).click();
  await saveBar(page);
  await visit(browser, vp, "site contact.showroom default", "/contact", "site:contact.showroom", { base: "/demo/about-showroom" });

  // ---- h. no sideways scroll on a phone
  if (vp.phone) {
    for (const path of ["/", "/about", "/collection", "/contact", LEAF]) {
      const c = await browser.newContext(vp.context);
      const p = await c.newPage();
      await p.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const fits = await p.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth);
      ok(`phone: ${path} has no sideways scroll`, fits);
      await c.close();
    }
  }

  // ---- concurrent refreshes never leave an older list: the listed version equals the newest content version
  await page.goto(`${BASE}/admin`);
  const burst = await page.evaluate(async () => {
    const meRes = await fetch("/api/admin/me");
    if (!meRes.ok) return [`me ${meRes.status}`];
    const me = await meRes.json();
    const go = () => fetch("/api/admin/live/refresh", { method: "POST", headers: { "X-CSRF-Token": me.csrf } }).then((r) => r.status);
    return Promise.all([go(), go(), go(), go()]);
  });
  ok("four overlapping refreshes all succeed", burst.every((s) => s === 200), burst.join(","));
  // Two saves at once (a card and a site place), each followed by its refresh, also at once: the list left in R2
  // is the one for the newest content version and holds both photos.
  const both = await page.evaluate(
    async ({ catId }) => {
      const me = await (await fetch("/api/admin/me")).json();
      const h = { "X-CSRF-Token": me.csrf, "Content-Type": "application/json" };
      const save = (method, path, body) =>
        fetch(`/api/admin${path}`, { method, headers: h, body: JSON.stringify(body) }).then(() => fetch("/api/admin/live/refresh", { method: "POST", headers: h }).then((r) => r.status));
      return Promise.all([save("PATCH", `/categories/${catId}`, { imageKey: "none" }), save("PUT", "/site/images/about.story", { mediaKey: "none" })]);
    },
    { catId: cat.id },
  );
  const contentVersion = JSON.parse(
    execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", `"SELECT version FROM content_state WHERE id = 1"`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: true }),
  )[0].results[0].version;
  const listed = JSON.parse(execFileSync("npx", ["wrangler", "r2", "object", "get", "delta-furnishings-media/live/images.json", "--local", "--pipe"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: true }));
  ok(
    "two concurrent saves: the list in R2 is for the newest content version and has both changes",
    both.every((s) => s === 200) && listed.version === contentVersion && listed.places[`c${cat.id}`] === null && listed.places["site:about.story"] === null,
    JSON.stringify({ both, contentVersion, version: listed.version }),
  );

  // ---- put everything back
  await papi(page, "PATCH", `/categories/${cat.id}`, { imageKey: start.card });
  await papi(page, "PATCH", `/subcategories/${type.id}`, { imageKey: start.type });
  for (const s of ["about.story", "contact.showroom"]) await papi(page, "PUT", `/site/images/${s}`, { mediaKey: start.sites[s] });
  const library = (await papi(page, "GET", "/media?limit=48")).data?.items ?? [];
  for (const m of library) if (uploaded.has(m.key) && m.usedBy.length === 0) await papi(page, "DELETE", `/media/${m.id}`);
  await ctx.close();
}

const browser = await pw.chromium.launch();
const VIEWPORTS = [
  { name: "desktop", ip: "10.31.0.1", phone: false, context: { viewport: { width: 1440, height: 900 } } },
  { name: "phone", ip: "10.31.0.2", phone: true, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
];
try {
  for (const vp of VIEWPORTS) await run(browser, vp);
} catch (e) {
  ok("the flow ran to the end", false, e instanceof Error ? e.stack : String(e));
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
