// Header photo after moving between pages inside the site (client navigation).
//   node scripts/nav-hero-check.mjs [base] [--net fast|slow|both] [--out file.json]
// At 1440x900 and 390x844 (3x pixels, touch), on a fast and a slow network (as in page-weight.mjs:
// 600 ms latency, 500/250 kbit/s, 4x CPU), it opens Home and then goes Home -> About -> Contact ->
// Collection -> Home through the header links (phone: through the menu), scrolling each page to 60% of
// its height first, so a smooth scroll to the top would show. Then Back twice and Forward once.
// Per step: time from the click to the URL change; window.scrollY at the first animation frame after
// the URL changes; time until the new page's header photo (.page-hero-img, or the active Home slide)
// is loaded; when that photo's request started compared with the end of the page data (_rsc) request.
// Criteria:
//   (a) links: scrollY <= 1 at the first frame after the URL change (no visible scroll-up)
//   (b) fast links: photo shown <= 1000 ms after the click
//   (c) slow links: photo request starts no later than 150 ms after the page data arrived
//   (d) fast Back/Forward: photo shown <= 300 ms after the history step
import * as pw from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const base = args.find((a) => /^https?:\/\//.test(a)) ?? "http://localhost:8787";
const out = opt("out");
const nets = opt("net", "both") === "both" ? ["fast", "slow"] : [opt("net")];
if (/^https:\/\/localhost[:/]/.test(base)) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
const SLOW = { offline: false, latency: 600, downloadThroughput: (500 * 1000) / 8, uploadThroughput: (250 * 1000) / 8 };
const heroSelector = (path) => (path === "/" ? '.hero-slide[data-active="true"] img' : ".page-hero-img");
const ROUTE = ["/about", "/contact", "/collection", "/"];

const results = [];
const ok = (name, pass, detail = "") => results.push(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
const report = { base, date: new Date().toISOString(), runs: [] };

const browser = await pw.chromium.launch();

async function run(profileName, net) {
  const context = await browser.newContext({ ...PROFILES[profileName], ignoreHTTPSErrors: true });
  // Watches URL changes made by the router (pushState) and by Back/Forward (popstate), and notes the
  // scroll position at the first animation frame after each.
  await context.addInitScript(() => {
    const nav = (window.__nav = { events: [], click: null, shown: null });
    const mark = (kind) => {
      const ev = { kind, path: location.pathname, t: performance.now(), scrollY: window.scrollY, frameScrollY: null, frameT: null };
      nav.events.push(ev);
      requestAnimationFrame(() => {
        ev.frameScrollY = window.scrollY;
        ev.frameT = performance.now();
      });
    };
    const push = history.pushState;
    history.pushState = function (...a) {
      const r = push.apply(this, a);
      mark("push");
      return r;
    };
    addEventListener("popstate", () => mark("pop"));
    document.addEventListener("click", () => (nav.click = performance.now()), true);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(net === "slow" ? 180_000 : 30_000);
  const cdp = await context.newCDPSession(page);
  if (net === "slow") {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", SLOW);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  // Network timings (epoch ms, the browser's clock).
  const finished = [];
  page.on("requestfinished", (req) => {
    const t = req.timing();
    const isRsc = /[?&]_rsc=/.test(req.url()) || req.headers()["rsc"] === "1";
    finished.push({ url: req.url(), start: t.startTime, end: t.responseEnd >= 0 ? t.startTime + t.responseEnd : null, isRsc });
  });
  const origin = await (async () => {
    await page.goto(new URL("/", base).href, { waitUntil: "load" });
    return page.evaluate(() => ({ timeOrigin: performance.timeOrigin }));
  })();
  const epoch = (t) => (t == null ? null : origin.timeOrigin + t);
  // Wait for the first Home photo of the full load.
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return el && el.complete && el.naturalWidth > 0;
  }, heroSelector("/"));
  await page.waitForTimeout(800);

  const steps = [];
  // Starts a rAF watcher in the page that notes when a new header photo (an element that was not there
  // before, or the same element with another file) has loaded.
  const watchPhoto = (path) =>
    page.evaluate((sel) => {
      const before = new Map([...document.querySelectorAll(".page-hero-img, .hero-slide img")].map((el) => [el, el.currentSrc]));
      window.__nav.shown = null;
      const t0 = performance.now();
      const tick = () => {
        const el = document.querySelector(sel);
        if (el && (!before.has(el) || before.get(el) !== el.currentSrc) && el.complete && el.naturalWidth > 0) {
          window.__nav.shown = { t: performance.now(), src: el.currentSrc };
          return;
        }
        if (performance.now() - t0 < 120_000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return performance.now();
    }, heroSelector(path));

  async function finishStep(step, path, kind, startT) {
    await page.waitForFunction(() => window.__nav.shown !== null, null, { timeout: net === "slow" ? 120_000 : 15_000 }).catch(() => {});
    await page.waitForTimeout(400);
    const nav = await page.evaluate(() => window.__nav);
    const ev = nav.events.find((e) => e.t >= startT - 1 && e.path === path) ?? null;
    const shown = nav.shown;
    const urlT = ev?.t ?? null;
    // The page data the router used: the last _rsc response for this path that ended before the URL change.
    const pathOf = (u) => new URL(u).pathname;
    // Requests from up to 1 s before the step count: a link prefetches on hover or touch, just before the click.
    const since = epoch(startT) - 1000;
    const rscs = finished.filter((f) => f.isRsc && pathOf(f.url) === path && f.end != null && f.start >= since);
    const rsc = rscs.filter((f) => urlT == null || f.end <= epoch(urlT) + 5).sort((a, b) => b.end - a.end)[0] ?? rscs[0] ?? null;
    const photo = shown ? finished.filter((f) => f.url === shown.src && f.start >= since).sort((a, b) => b.start - a.start)[0] ?? null : null;
    const rel = (e) => (e == null ? null : Math.round(e - epoch(startT)));
    const row = {
      step,
      path,
      kind,
      clickToUrl: urlT == null ? null : Math.round(urlT - startT),
      scrollYAtFirstFrame: ev?.frameScrollY ?? null,
      scrollYBefore: kind === "link" ? stepScroll : null,
      shownMs: shown ? Math.round(shown.t - startT) : null,
      photo: shown?.src?.replace(new URL(base).origin, "") ?? null,
      photoRequest: photo ? { start: rel(photo.start), end: rel(photo.end) } : "no request (cache)",
      rsc: rsc ? { start: rel(rsc.start), end: rel(rsc.end) } : null,
      photoStartAfterRscEnd: photo && rsc ? Math.round(photo.start - rsc.end) : null,
    };
    steps.push(row);
    const tag = `${profileName} ${net}: ${step}`;
    if (kind === "link") {
      ok(`${tag}: no scroll-up seen after the URL change`, ev != null && ev.frameScrollY != null && ev.frameScrollY <= 1, `scrollY ${ev?.frameScrollY ?? "?"} at the first frame, was ${stepScroll}`);
      if (net === "fast") ok(`${tag}: header photo shown within 1000 ms`, row.shownMs != null && row.shownMs <= 1000, `${row.shownMs ?? "never"} ms`);
      else
        ok(
          `${tag}: photo request starts <= 150 ms after the page data`,
          row.photoStartAfterRscEnd != null ? row.photoStartAfterRscEnd <= 150 : row.photoRequest === "no request (cache)" && row.shownMs != null,
          row.photoStartAfterRscEnd != null ? `${row.photoStartAfterRscEnd} ms (data ended ${row.rsc.end} ms, photo started ${row.photoRequest.start} ms after the click; shown ${row.shownMs} ms)` : `rsc ${JSON.stringify(row.rsc)}, photo ${JSON.stringify(row.photoRequest)}, shown ${row.shownMs}`,
        );
    } else {
      if (net === "fast") ok(`${tag}: header photo shown within 300 ms`, row.shownMs != null && row.shownMs <= 300, `${row.shownMs ?? "never"} ms`);
      else results.push(`INFO  ${tag}: photo shown after ${row.shownMs ?? "never"} ms`);
    }
  }

  let from = "/";
  let stepScroll = 0;
  for (const path of ROUTE) {
    stepScroll = await page.evaluate(() => {
      window.scrollTo({ top: Math.round(document.documentElement.scrollHeight * 0.6), behavior: "instant" });
      return Math.round(window.scrollY);
    });
    await page.waitForTimeout(400);
    let startT;
    if (profileName === "phone") {
      await page.locator('button[aria-controls="mobile-menu"]').tap();
      const link = page.locator(`nav[aria-label="Mobile"] a[href="${path}"]`);
      await link.waitFor({ state: "visible" });
      await page.waitForTimeout(600);
      startT = await watchPhoto(path);
      await link.tap();
    } else {
      startT = await watchPhoto(path);
      await page.locator(`nav[aria-label="Main"] a[href="${path}"]`).click();
    }
    await page.waitForURL((u) => u.pathname === path);
    // Measure from the click itself when the page saw it (the tap or click event).
    const click = await page.evaluate(() => window.__nav.click);
    const t = click != null && click >= startT ? click : startT;
    await finishStep(`${from} -> ${path}`, path, "link", t);
    from = path;
  }
  for (const [kind, expected] of [["back", "/collection"], ["back", "/contact"], ["forward", "/collection"]]) {
    await page.waitForTimeout(300);
    const startT = await watchPhoto(expected);
    if (kind === "back") await page.goBack({ waitUntil: "commit" });
    else await page.goForward({ waitUntil: "commit" });
    await finishStep(`${kind} to ${expected}`, expected, "history", startT);
  }
  await context.close();
  report.runs.push({ profile: profileName, net, steps });
  for (const s of steps)
    console.log(
      `  ${profileName.padEnd(7)} ${net.padEnd(4)} ${s.step.padEnd(26)} url ${String(s.clickToUrl ?? "-").padStart(5)} ms  scrollY@frame ${String(s.scrollYAtFirstFrame ?? "-").padStart(5)}` +
        `  photo ${String(s.shownMs ?? "never").padStart(5)} ms  data end ${String(s.rsc?.end ?? "-").padStart(5)}  photo req ${typeof s.photoRequest === "string" ? "cache" : String(s.photoRequest.start).padStart(5)}`,
    );
}

for (const net of nets) for (const profileName of ["desktop", "phone"]) {
  try {
    await run(profileName, net);
  } catch (e) {
    ok(`${profileName} ${net}: run finished`, false, e.message.split("\n")[0]);
  }
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ ...report, results }, null, 2));
  }
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((x) => x.startsWith("FAIL")) ? 1 : 0);
