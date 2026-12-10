// What a first visit to each public page downloads, and how fast it shows.
//   node scripts/page-weight.mjs [base] [--profile phone|desktop] [--net fast|slow] [--out file.json] [--timeout ms]
// phone = 390x844 at 3x pixels, touch; desktop = 1440x900 at 1x.
// fast = no throttling; slow = 600 ms extra latency, 500 kbit/s down, 250 kbit/s up and a 4x slower CPU
// (a weak phone on a long, slow path).
// Every page opens in a new browser context, so nothing is cached. Bytes are what went over the wire
// (Chromium's encodedDataLength), per kind of file, for the first view (until the load event + 1.5 s,
// no scrolling) and in full (after scrolling to the bottom). Also: TTFB, FCP, LCP (which element, which
// file, its bytes), photos requested before the first paint, lazy photos, and an "overshoot" table:
// for each photo, the file's width against the pixels it covers on screen (box width x pixel ratio;
// for object-fit: cover the width the photo is drawn at), with the srcset candidate the browser chose
// and the smallest one that would have been sharp enough.
import * as pw from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { findDesignPage } from "./find-design-page.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const base = args.find((a) => /^https?:\/\//.test(a)) ?? "http://localhost:8787";
const profileName = opt("profile", "phone");
const netName = opt("net", "fast");
const out = opt("out");
const PAGE_TIMEOUT = Number(opt("timeout", netName === "slow" ? 240_000 : 60_000));
if (/^https:\/\/localhost[:/]/.test(base)) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const PROFILES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const NETS = {
  fast: null,
  slow: { latency: 600, downloadThroughput: (500 * 1000) / 8, uploadThroughput: (250 * 1000) / 8, cpu: 4 },
};
if (!PROFILES[profileName] || !(netName in NETS)) {
  console.log("usage: node scripts/page-weight.mjs [base] --profile phone|desktop --net fast|slow [--out file.json]");
  process.exit(2);
}

const KIND = { Document: "document", Script: "script", Stylesheet: "stylesheet", Font: "font", Image: "image", Fetch: "fetch", XHR: "fetch" };
const kindOf = (type) => KIND[type] ?? "other";

let designPage = null;
try {
  designPage = await findDesignPage(base);
  console.log(`design page: ${designPage}`);
} catch (e) {
  console.log(`design page not found (${e.message}); skipped`);
}
const pages = ["/", "/collection", "/collection/curtains-blinds", designPage, "/about", "/contact"].filter(Boolean);

const browser = await pw.chromium.launch();
const report = { base, profile: profileName, net: netName, designPage, date: new Date().toISOString(), pages: [] };
const save = () => {
  if (!out) return;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));
};

function totals(requests) {
  const byType = {};
  let bytes = 0;
  for (const r of requests) {
    const k = kindOf(r.type);
    byType[k] ??= { bytes: 0, requests: 0 };
    byType[k].bytes += r.bytes;
    byType[k].requests++;
    bytes += r.bytes;
  }
  return { bytes, requests: requests.length, byType };
}

// Runs in the page: every loaded <img> with a box, its file width against the pixels it covers.
function overshootIn(onlyViewport) {
  const dpr = devicePixelRatio;
  const rows = [];
  for (const img of document.images) {
    if (!img.complete || !img.naturalWidth) continue;
    const r = img.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const inView = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    if (onlyViewport && !inView) continue;
    const fit = getComputedStyle(img).objectFit;
    const aspect = img.naturalWidth / img.naturalHeight;
    const shown = fit === "cover" ? Math.max(r.width, r.height * aspect) : fit === "contain" ? Math.min(r.width, r.height * aspect) : r.width;
    const need = shown * dpr;
    const candidates = (img.srcset || "")
      .split(",")
      .map((s) => s.trim().split(/\s+/))
      .filter((p) => p[0] && /^\d+w$/.test(p[1] ?? ""))
      .map((p) => ({ url: new URL(p[0], location.href).href, w: parseInt(p[1], 10) }))
      .sort((a, b) => a.w - b.w);
    // With a srcset, naturalWidth is divided by the candidate's density (w / slot), so the file's
    // real width is the chosen candidate's w descriptor.
    const chosen = candidates.find((c) => c.url === img.currentSrc)?.w ?? null;
    const fileWidth = chosen ?? img.naturalWidth;
    rows.push({
      src: img.currentSrc.replace(location.origin, ""),
      cls: (img.getAttribute("class") ?? "").split(/\s+/).filter(Boolean).slice(0, 2).join(" "),
      sizes: img.getAttribute("sizes"),
      loading: img.loading,
      visible: img.checkVisibility ? img.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : null,
      fileWidth,
      naturalWidth: img.naturalWidth,
      boxWidth: Math.round(r.width),
      shownWidth: Math.round(shown),
      dpr,
      needPx: Math.round(need),
      ratio: Number((fileWidth / need).toFixed(2)),
      chosen,
      smallestCovering: (candidates.find((c) => c.w >= need) ?? candidates.at(-1))?.w ?? null,
    });
  }
  return rows;
}

async function measurePage(path) {
  const context = await browser.newContext({ ...PROFILES[profileName], ignoreHTTPSErrors: true });
  await context.addInitScript(() => {
    window.__perf = { fcp: null, lcp: null };
    performance.setResourceTimingBufferSize?.(2000);
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.name === "first-contentful-paint") window.__perf.fcp = e.startTime;
    }).observe({ type: "paint", buffered: true });
    new PerformanceObserver((list) => {
      const e = list.getEntries().at(-1);
      if (!e) return;
      const el = e.element;
      window.__perf.lcp = {
        time: e.startTime,
        url: e.url || null,
        size: e.size,
        tag: el ? el.tagName.toLowerCase() : null,
        id: el?.id || null,
        cls: el ? (el.getAttribute("class") ?? "").slice(0, 80) : null,
        currentSrc: el?.currentSrc || null,
      };
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  const net = NETS[netName];
  if (net) {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: net.latency, downloadThroughput: net.downloadThroughput, uploadThroughput: net.uploadThroughput });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: net.cpu });
  }
  const requests = new Map();
  cdp.on("Network.requestWillBeSent", (e) => {
    if (/^(data|blob):/.test(e.request.url)) return;
    requests.set(e.requestId, { url: e.request.url, type: e.type ?? "Other", bytes: 0, done: false });
  });
  cdp.on("Network.loadingFinished", (e) => {
    const r = requests.get(e.requestId);
    if (r) Object.assign(r, { bytes: e.encodedDataLength, done: true });
  });
  cdp.on("Network.loadingFailed", (e) => {
    const r = requests.get(e.requestId);
    if (r) Object.assign(r, { done: true, failed: e.errorText });
  });

  const url = new URL(path, base).href;
  await page.goto(url, { waitUntil: "load", timeout: PAGE_TIMEOUT });
  await page.waitForTimeout(1500);
  const firstRequests = [...requests.values()].map((r) => ({ ...r }));
  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = window.__perf.fcp;
    return {
      ttfb: nav ? Math.round(nav.responseStart) : null,
      domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      load: nav ? Math.round(nav.loadEventEnd) : null,
      fcp: fcp == null ? null : Math.round(fcp),
      lcp: window.__perf.lcp,
      startedBeforeFcp: fcp == null ? [] : performance.getEntriesByType("resource").filter((e) => e.startTime < fcp).map((e) => ({ url: e.name, start: Math.round(e.startTime) })),
    };
  });
  const firstOvershoot = await page.evaluate(overshootIn, true);

  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 150));
    }
  });
  await page.waitForTimeout(2500);
  const fullRequests = [...requests.values()];
  const fullOvershoot = await page.evaluate(overshootIn, false);
  const lazy = await page.evaluate(() => [...document.images].filter((i) => i.loading === "lazy").map((i) => (i.currentSrc || i.src).replace(location.origin, "")));
  await context.close();

  const bytesOf = (u) => fullRequests.filter((r) => r.url === u).reduce((s, r) => s + r.bytes, 0);
  const imageUrls = new Set(fullRequests.filter((r) => r.type === "Image").map((r) => r.url));
  const lcp = metrics.lcp ? { ...metrics.lcp, time: Math.round(metrics.lcp.time), bytes: metrics.lcp.url ? bytesOf(metrics.lcp.url) : null } : null;
  return {
    path,
    ttfb: metrics.ttfb,
    fcp: metrics.fcp,
    lcp,
    load: metrics.load,
    firstView: totals(firstRequests),
    full: totals(fullRequests),
    imagesBeforeFcp: metrics.startedBeforeFcp.filter((e) => imageUrls.has(e.url)).map((e) => ({ ...e, url: e.url.replace(new URL(base).origin, ""), bytes: bytesOf(e.url) })),
    lazyImages: lazy,
    overshootFirstView: firstOvershoot,
    overshootFull: fullOvershoot,
    unfinished: fullRequests.filter((r) => !r.done).map((r) => r.url),
    failed: fullRequests.filter((r) => r.failed).map((r) => `${r.url} ${r.failed}`),
  };
}

const kb = (n) => (n == null ? "-" : `${(n / 1024).toFixed(0)}K`);
for (const path of pages) {
  try {
    const r = await measurePage(path);
    report.pages.push(r);
    const over = r.overshootFull.filter((o) => o.ratio > 1.3).length;
    console.log(
      `${path.padEnd(48)} first ${kb(r.firstView.bytes).padStart(6)} (img ${kb(r.firstView.byType.image?.bytes ?? 0).padStart(5)}, ${String(r.firstView.requests).padStart(3)} req)` +
        `  full ${kb(r.full.bytes).padStart(6)} (img ${kb(r.full.byType.image?.bytes ?? 0).padStart(5)}, ${String(r.full.requests).padStart(3)} req)` +
        `  TTFB ${r.ttfb} FCP ${r.fcp} LCP ${r.lcp?.time ?? "-"} ms` +
        `  LCP ${r.lcp?.tag ?? "-"}${r.lcp?.cls ? "." + r.lcp.cls.split(/\s+/)[0] : ""} ${r.lcp?.url ? r.lcp.url.replace(new URL(base).origin, "") + " " + kb(r.lcp.bytes) : ""}` +
        `  img<FCP ${r.imagesBeforeFcp.length}  lazy ${r.lazyImages.length}  over1.3x ${over}`,
    );
  } catch (e) {
    console.log(`${path.padEnd(48)} FAILED: ${e.message.split("\n")[0]}`);
    report.pages.push({ path, error: e.message.split("\n")[0] });
  }
  save();
}
await browser.close();
if (out) console.log(`written ${out}`);
process.exit(0);
