// Scroll smoothness of the public pages, with a 4x slower CPU.
//   node scripts/scroll-smooth-check.mjs [base] [--out file.json]
// Phone (390x844, 3x pixels, touch) and desktop (1440x900, mouse). After the page has loaded and
// rested for 2 s, Chromium scrolls 4000 px down at 1500 px/s (desktop: CDP Input.synthesizeScrollGesture
// with the mouse wheel; phone: finger drags sent as raw touch events) while the page records the gaps between animation frames (as frameTiming() in
// scripts/interaction-check.mjs) and long tasks (> 50 ms of main-thread work).
// PASS when no more than 3 frames per page take over 50 ms (the interaction-check "scrolling smooth" bar).
import * as pw from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { findDesignPage } from "./find-design-page.mjs";

const args = process.argv.slice(2);
const i = args.indexOf("--out");
const out = i >= 0 ? args[i + 1] : null;
const base = args.find((a) => /^https?:\/\//.test(a)) ?? "http://localhost:8787";
if (/^https:\/\/localhost[:/]/.test(base)) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const PROFILES = {
  phone: { context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, source: "touch" },
  desktop: { context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, source: "mouse" },
};
const designPage = await findDesignPage(base);
const pages = ["/", "/collection", designPage, "/about", "/contact"];

const results = [];
const ok = (name, pass, detail = "") => results.push(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
const report = { base, designPage, date: new Date().toISOString(), runs: [] };
const browser = await pw.chromium.launch();

for (const [profileName, profile] of Object.entries(PROFILES)) {
  for (const path of pages) {
    const context = await browser.newContext({ ...profile.context, ignoreHTTPSErrors: true });
    await context.addInitScript(() => {
      window.__longTasks = [];
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) window.__longTasks.push({ start: e.startTime, duration: e.duration });
        }).observe({ type: "longtask", buffered: true });
      } catch {
        /* no long task timing */
      }
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(new URL(path, base).href, { waitUntil: "networkidle", timeout: 60_000 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.waitForTimeout(2000);
    const vp = profile.context.viewport;
    // Frame gaps for as long as the gesture runs.
    await page.evaluate(() => {
      const ft = (window.__ft = { gaps: [], run: true, start: performance.now(), end: 0 });
      let last = performance.now();
      const tick = (now) => {
        ft.gaps.push(now - last);
        last = now;
        if (ft.run) requestAnimationFrame(tick);
        else ft.end = now;
      };
      requestAnimationFrame(tick);
    });
    if (profile.source === "mouse") {
      await cdp.send("Input.synthesizeScrollGesture", { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2), yDistance: -4000, speed: 1500, gestureSourceType: "mouse" });
    } else {
      // A touch synthesizeScrollGesture does not scroll in headless Chromium (scrollY stays 0), so the
      // phone gets the same 4000 px at 1500 px/s as real finger drags: 8 swipes of 500 px up the screen
      // (25 px per 60 Hz frame), each through raw touch events.
      const x = Math.round(vp.width / 2);
      const top = Math.round(vp.height * 0.8);
      for (let swipe = 0; swipe < 8; swipe++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: top }] });
        const t0 = Date.now();
        for (let k = 1; k <= 20; k++) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: top - k * 25 }] });
          const wait = t0 + k * (1000 / 60) - Date.now();
          if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
    }
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const ft = window.__ft;
      ft.run = false;
      const gaps = ft.gaps.slice(1).sort((a, b) => a - b);
      const end = performance.now();
      const tasks = window.__longTasks.filter((t) => t.start >= ft.start && t.start <= end);
      return {
        frames: gaps.length,
        p95: Number((gaps[Math.floor(gaps.length * 0.95)] ?? 0).toFixed(1)),
        max: Number((gaps.at(-1) ?? 0).toFixed(1)),
        over50: gaps.filter((g) => g > 50).length,
        longTasks: tasks.length,
        longTaskMs: Math.round(tasks.reduce((s, t) => s + t.duration, 0)),
        scrolledTo: Math.round(window.scrollY),
        durationMs: Math.round(end - ft.start),
      };
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await context.close();
    report.runs.push({ profile: profileName, path, ...r });
    console.log(
      `  ${profileName.padEnd(7)} ${path.padEnd(48)} frames ${String(r.frames).padStart(4)}  p95 ${String(r.p95).padStart(5)} ms  max ${String(r.max).padStart(6)} ms` +
        `  over 50 ms ${String(r.over50).padStart(3)}  long tasks ${r.longTasks} (${r.longTaskMs} ms)  scrolled to ${r.scrolledTo}`,
    );
    ok(`${profileName} ${path}: scrolling smooth (frames over 50 ms <= 3)`, r.over50 <= 3, `${r.over50} of ${r.frames}, p95 ${r.p95} ms, max ${r.max} ms`);
  }
}
await browser.close();
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ ...report, results }, null, 2));
}
console.log(results.join("\n"));
process.exit(results.some((x) => x.startsWith("FAIL")) ? 1 : 0);
