// Checks the Home page interactions and animation smoothness in a real
// browser (run against `npm run preview` on port 8787).
//   - hero dots change the slide; headline animates word by word; the hero
//     moves on by itself (mouse over it, after a hidden tab), dots only
//   - category hover widens the card, then the subcategories appear one by
//     one; names never re-wrap and nothing overlaps (desktop)
//   - Home after a client-side link and after back/forward shows everything
//   - footer spans the full width
//   - interactive room (the client's photo), for every item and look the page
//     lists: no layer loads before the room is touched; tapping an item wipes
//     in its next look, smoothly, with nothing drawn over it, and opens it in
//     the panel; the edge layers show while any item shows a new look; every
//     swatch shows its look, Enquire names it, View goes to its collection; a
//     look stays when another item changes; 16:9 from 640 px, and on a
//     phone 4:3 zoomed in with the sides cut off (no panning), with phone-sized files
//   - no <video> anywhere
//   - enquiry form errors, B2B firm field and submit
//   - phone menu opens and closes
//   - frame timing while animations run (long frames = visible stutter)
//   - About Us: photo header, reveals, smooth scrolling, links; Gallery gone
//   - Contact: links, hover, the enquiry form sends with source "contact"
//   - Collection: routes and 404, the tree (where you are, red threads,
//     branches slide open), described type cards, breadcrumbs, the phone
//     Browse bar, viewer (zoom, steps, smooth Esc close, full screen on a
//     phone), no cropped photos, no sideways scroll, no "WhatsApp" wording
//   - Logo: light over photos, colour once scrolled, grey in the footer
import { readFileSync } from "node:fs";
import * as pw from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:8787/";
const results = [];
const ok = (name, pass, detail = "") => results.push(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);

// Records requestAnimationFrame gaps for `ms` milliseconds.
async function frameTiming(page, ms) {
  return page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const gaps = [];
        let last = performance.now();
        const start = last;
        function tick(now) {
          gaps.push(now - last);
          last = now;
          if (now - start < duration) requestAnimationFrame(tick);
          else {
            gaps.sort((a, b) => a - b);
            resolve({
              frames: gaps.length,
              p95: gaps[Math.floor(gaps.length * 0.95)],
              max: gaps[gaps.length - 1],
              over50: gaps.filter((g) => g > 50).length,
            });
          }
        }
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

const ENGINE = process.env.ENGINE ?? "chromium";
const browser = await pw[ENGINE].launch();
// A local https Worker (LOCAL_HTTPS=1 node worker/dev/start.mjs) has a self-signed certificate.
if (/^https:\/\/localhost[:/]/.test(url)) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
for (const m of ["newContext", "newPage"]) {
  const orig = browser[m].bind(browser);
  browser[m] = (o = {}) => orig({ ignoreHTTPSErrors: true, ...o });
}
// CPU throttling and raw touch input exist only in Chromium (CDP). In Firefox
// and WebKit the same checks run unthrottled, and a swipe is sent as touch
// pointer events, which is what the room listens to.
// Frame pacing is judged in Chromium only, where the CPU is throttled 4x
// through CDP. Headless Firefox and WebKit draw without a GPU and cannot be
// throttled, so their frame gaps are recorded but not judged.
const smooth = (name, pass, detail) => (ENGINE === "chromium" ? ok(name, pass, detail) : results.push(`INFO  ${name} (${detail}; headless ${ENGINE}, not judged)`));
async function devtools(page) {
  if (ENGINE === "chromium") return page.context().newCDPSession(page);
  let down = null;
  const pointer = (type, x, y) =>
    page.evaluate(
      ([type, x, y]) => {
        const target = document.elementFromPoint(x, y) ?? document.body;
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: "touch", isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, clientX: x, clientY: y }));
      },
      [type, x, y],
    );
  return {
    async send(method, params) {
      if (method !== "Input.dispatchTouchEvent") return;
      const p = params.touchPoints[0] ?? down;
      if (params.type === "touchStart") down = p;
      await pointer({ touchStart: "pointerdown", touchMove: "pointermove", touchEnd: "pointerup" }[params.type], p.x, p.y);
      if (params.type === "touchMove") down = p;
    },
  };
}

// Interactive room: the depth stack (objects with edge layers, item boxes) the page reads too.
const STACK = JSON.parse(readFileSync(new URL("../components/home/room/layers.json", import.meta.url), "utf8"));
const EDGE_IDS = STACK.objects.filter((o) => o.edge).map((o) => o.id);
// A point inside each item, in photo px (1672 x 941), away from its tap point.
// Inside the part a phone shows too (the phone cuts about 209 photo px off each side).
const TAPS = { curtains: [1032, 287], cushions: [640, 530], sofa: [840, 505], ottoman: [700, 800], rug: [340, 850], wall: [300, 120] };
// Where each item's View link goes (null: no link, the client has not chosen a collection yet).
const COLLECTIONS = { curtains: "/collection/curtains-blinds", cushions: "/collection/cushions", sofa: "/collection/upholstery-fabric", ottoman: null, rug: "/collection/carpets-mats", wall: "/collection/wallpaper" };
// A look layer or an edge layer file (not the base photo, not a swatch).
const LAYER_FILE = /^\/demo\/room\/[a-z]+\/[a-z0-9-]+-(640|960|1280|1672)\.webp$/;
// The listed items and their looks, in the page's order (the first look is the client's own).
const roomItems = (room) =>
  room.locator("[data-element]").evaluateAll((els) =>
    els.map((e) => ({ slug: e.dataset.element, looks: [...e.querySelectorAll('[role="radio"][data-look]')].map((r) => r.dataset.look) })),
  );
// `stageBox`: the photo's own 16:9 box (.room-stage), which on phones is wider than the frame.
function roomTools(page, room, stageBox) {
  const onPhoto = ([x, y]) => [stageBox.x + (x / STACK.photo[0]) * stageBox.width, stageBox.y + (y / STACK.photo[1]) * stageBox.height];
  // The layer on top of an item ("none": the client's own, the photo itself).
  const topOf = (item) =>
    room.locator(`img.room-layer[data-item="${item}"]`).evaluateAll((els) => els.filter((e) => e.style.opacity === "1").sort((a, b) => b.style.zIndex - a.style.zIndex)[0]?.dataset.layer ?? "none");
  const waitTop = async (item, key, ms = 5000) => {
    const t0 = Date.now();
    for (;;) {
      const top = await topOf(item);
      if (top === key || Date.now() - t0 > ms) return top;
      await page.waitForTimeout(50);
    }
  };
  // Until no layer of the item is wiping.
  const settled = async (item, ms = 4000) => {
    const t0 = Date.now();
    while ((await room.locator(`img.room-layer-in[data-item="${item}"], img.room-layer-out[data-item="${item}"]`).count()) && Date.now() - t0 < ms) await page.waitForTimeout(50);
  };
  const edges = () => room.locator("img.room-layer[data-edge]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.edge, getComputedStyle(e).opacity])));
  // The clip-path of an item's layer while it wipes in ("in") or away ("out").
  const clipOf = (item, way) =>
    page
      .waitForFunction(
        ([item, way, re]) => {
          const e = document.querySelector(`img.room-layer-${way}[data-item="${item}"]`);
          const c = e && getComputedStyle(e).clipPath;
          return c && new RegExp(re).test(c) ? c : false;
        },
        // Part way: neither the first frame (100%) nor the last (0).
        [item, way, way === "in" ? "inset\\(0px 0px (?!100%)[1-9]" : "inset\\((?!100%)[1-9]"],
        { polling: "raf", timeout: 5000 },
      )
      .then((h) => h.jsonValue())
      .catch(() => "none");
  return { onPhoto, topOf, waitTop, settled, edges, clipOf };
}

// Desktop, with a 4x slower CPU to approximate a mid-range laptop/phone.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const cdp = await devtools(page);
  await page.goto(url, { waitUntil: "networkidle" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  // Hero slide change through a dot, with frame timing during the cross-fade
  // and the word-by-word headline.
  const dots = page.locator('button[aria-label^="Show slide"]');
  const titleBefore = await page.locator("h1").innerText();
  const timingPromise = frameTiming(page, 1600);
  await dots.nth(2).click();
  const heroTiming = await timingPromise;
  await page.waitForTimeout(400);
  const titleAfter = await page.locator("h1").innerText();
  ok("hero dot changes slide", titleBefore !== titleAfter, `"${titleAfter}"`);
  smooth("hero cross-fade smooth", heroTiming.over50 <= 2, `p95 ${heroTiming.p95.toFixed(1)} ms, max ${heroTiming.max.toFixed(1)} ms, frames >50ms: ${heroTiming.over50}`);

  const wordCount = await page.locator("h1 .word").count();
  ok("hero headline animates word by word", wordCount >= 4, `${wordCount} words`);
  await page.close();
}

// Hero timer, at normal speed: it must move on by itself every 6 s, even
// with the mouse resting on it (it used to stop there), keep going after
// the tab was in the background, and stop while paused.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url, { waitUntil: "load" });
  const h1 = () => page.locator("h1").innerText();
  await page.mouse.move(720, 450);
  const t0 = await h1();
  await page.waitForTimeout(9000);
  const t1 = await h1();
  ok("hero changes by itself with the mouse over it", t0 !== t1, `"${t0.slice(0, 22)}…" -> "${t1.slice(0, 22)}…"`);

  const setVisible = (v) =>
    page.evaluate((visible) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (visible ? "visible" : "hidden") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, v);
  await setVisible(false);
  await page.waitForTimeout(7000);
  const t2 = await h1();
  await setVisible(true);
  await page.waitForTimeout(7000);
  const t3 = await h1();
  ok("hero waits while the tab is hidden, then carries on", t2 === t1 && t3 !== t2);

  const heroButtons = await page.locator('section[aria-label="Showroom highlights"] button').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  ok("hero has slide dots only (no pause button)", heroButtons.length > 0 && heroButtons.every((l) => l?.startsWith("Show slide")), heroButtons.join(", "));

  // Header Enquire: a round icon that opens to show "Enquire" on hover.
  const enq = page.locator('header a.hdr-pill');
  await page.mouse.move(720, 600);
  await page.waitForTimeout(600);
  const enqRest = (await enq.boundingBox()).width;
  await enq.hover();
  await page.waitForTimeout(800);
  const enqOpen = (await enq.boundingBox()).width;
  const enqLabel = await enq.locator(".hdr-label > span > span").evaluate((s) => Number(getComputedStyle(s).opacity));
  await page.mouse.move(720, 600);
  await page.waitForTimeout(800);
  const enqBack = (await enq.boundingBox()).width;
  // At rest it must be an exact circle on every screen, including the wide
  // ones where the page's rem size scales up (it used to look like an egg).
  const shapes = [];
  for (const [w, h] of [[1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.mouse.move(w / 2, h - 60);
    await page.waitForTimeout(700);
    const box = await enq.boundingBox();
    shapes.push(`${w}px ${box.width.toFixed(1)}x${box.height.toFixed(1)}`);
    if (Math.abs(box.width - box.height) > 0.6) shapes.push("NOT ROUND");
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  ok("header Enquire is a circle at rest on wide screens", !shapes.includes("NOT ROUND"), shapes.join(", "));
  ok(
    "header Enquire opens on hover to show its label",
    enqRest <= 41 && enqOpen > 90 && enqLabel > 0.95 && enqBack <= 41,
    `${enqRest.toFixed(0)} px -> ${enqOpen.toFixed(0)} px -> ${enqBack.toFixed(0)} px`,
  );

  // Sections stay visible when React re-renders them. Simulated by having
  // React's own class handling rewrite the class list, as a hot reload or a
  // prop change does: the "shown" mark must survive.
  const cats = page.locator('section[aria-labelledby="categories-title"]');
  await cats.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await page.locator(".cat-card").evaluateAll((els) =>
    els.forEach((el) => {
      const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
      if (key) el.className = el[key].className;
    }),
  );
  await page.waitForTimeout(1200);
  const afterRerender = await page.locator(".cat-card").evaluateAll((els) => els.filter((el) => Number(getComputedStyle(el).opacity) > 0.9).length);
  const totalCards = await page.locator(".cat-card").count();
  ok("category cards stay visible after a re-render", totalCards >= 5 && afterRerender === totalCards, `${afterRerender} of ${totalCards}`);
  await page.close();
}

{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const cdp = await devtools(page);
  // Every room file the page asks for, from the first load on (the room's layers load on demand).
  const roomRequests = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/demo/room/")) roomRequests.push(path);
  });
  await page.goto(url, { waitUntil: "networkidle" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  // Category hover, on the second card (the one reported as not smooth),
  // then moving across all five.
  const cards = page.locator(".cat-card");
  const card = cards.nth(1);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);

  // Name, chip row and button of every card must not overlap, and each
  // name keeps its line count whether its card is open or closed.
  const cardLayout = () =>
    page.locator(".cat-card").evaluateAll((els) =>
      els.map((el) => {
        const box = (sel) => {
          const n = el.querySelector(sel);
          if (!n) return null;
          const r = n.getBoundingClientRect();
          return r.height > 1 ? { top: r.top, bottom: r.bottom } : null;
        };
        return { width: el.getBoundingClientRect().width, title: box("h3"), subs: box(".cat-subs"), button: box(".btn") };
      }),
    );
  const overlaps = (list) =>
    list.filter((c) => {
      const parts = [c.title, c.subs, c.button].filter(Boolean);
      return parts.some((a, i) => parts.slice(i + 1).some((b) => a.bottom > b.top + 0.5));
    }).length;
  const rest = await cardLayout();

  const hoverTiming = frameTiming(page, 2600);
  await card.hover();
  await page.waitForTimeout(700);
  for (let i = 0; i < 5; i++) {
    await cards.nth(i).hover();
    await page.waitForTimeout(350);
  }
  await card.hover();
  const catTiming = await hoverTiming;

  // Chips rise in one after another: shortly after hover, the first is
  // further along than the last.
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1200);
  await card.hover();
  await page.waitForTimeout(430);
  const early = await card.locator(".cat-chip").evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).opacity)));
  await page.waitForTimeout(1200);
  const open = await cardLayout();
  const chipOps = await card.locator(".cat-chip").evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).opacity)));
  const others = open.filter((_, i) => i !== 1).map((c) => c.width);
  const widen = open[1].width / Math.max(...others);
  const titleSteady = rest.every((c, i) => Math.abs(c.title.bottom - c.title.top - (open[i].title.bottom - open[i].title.top)) < 1);

  ok("category hover widens the card", widen > 1.6, `${open[1].width.toFixed(0)} px vs ${Math.max(...others).toFixed(0)} px for the others`);
  ok("category hover reveals subcategories", chipOps.length > 0 && chipOps.every((o) => o > 0.95), `chip opacity ${chipOps.map((o) => o.toFixed(2)).join(",")}`);
  ok("subcategories appear one by one", early.length > 1 && early[0] > early[early.length - 1] + 0.1, `at 0.43 s: ${early.map((o) => o.toFixed(2)).join(",")}`);
  ok("category names never re-wrap", titleSteady);
  ok("no overlapping text in category cards", overlaps(rest) === 0 && overlaps(open) === 0, `rest ${overlaps(rest)}, open ${overlaps(open)}`);
  smooth("category hover smooth", catTiming.over50 <= 1, `p95 ${catTiming.p95.toFixed(1)} ms, max ${catTiming.max.toFixed(1)} ms, frames >50ms: ${catTiming.over50}`);

  // Interactive room (Home 03): the client's room photo; every item listed in the panel
  // ([data-element]) changes through layers over it, loaded on demand. Items and looks are read
  // from the page; the first look of each is the client's own (the photo itself).
  const room = page.locator('section[aria-labelledby="room-title"]');
  // The mouse away from the room first: the mouse entering it starts loading its layers.
  await page.mouse.move(5, 5);
  await room.locator(".room-frame").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1400);
  const frameBox = await room.locator(".room-frame").boundingBox();
  ok("room frame is 16:9", Math.abs(frameBox.width / frameBox.height - 16 / 9) < 0.01, (frameBox.width / frameBox.height).toFixed(3));
  const svgs = await room.locator(".room-frame svg").count();
  const photos = await room.locator("img.room-photo").evaluateAll((els) => els.map((e) => ({ file: e.currentSrc.split("/").pop(), ok: e.complete && e.naturalWidth > 0 })));
  ok("room is the photo (no drawing), one photo, it loads", svgs === 0 && photos.length === 1 && photos.every((p) => p.ok), JSON.stringify(photos));
  const items = await roomItems(room);
  const R = roomTools(page, room, await room.locator(".room-stage").boundingBox());
  ok("room lists every item that has a look besides its own", items.length >= 2 && items.every((i) => i.looks.length > 1), items.map((i) => `${i.slug}:${i.looks.length}`).join(", "));
  // Nothing of the layers loads with the page (the swatches of the open panel may).
  const earlyLayers = await room.locator("img.room-layer").count();
  const earlyFiles = roomRequests.filter((p) => LAYER_FILE.test(p));
  ok("no layer or edge file loads before the room is touched", earlyLayers === 0 && earlyFiles.length === 0, `${earlyLayers} layers on the page, ${earlyFiles.length} files ${earlyFiles.slice(0, 3).join(" ")}`);
  // Each item's name, from its tap point ("Curtains: Peach sheer. Show the next fabric").
  const spots = await room.locator("[data-spot]").evaluateAll((els) => els.map((e) => [e.dataset.spot, e.getAttribute("aria-label").split(":")[0]]));
  const NAME = Object.fromEntries(spots);
  ok("one tap point per listed item", spots.map(([s]) => s).join() === items.map((i) => i.slug).join(), spots.map(([s]) => s).join(", "));
  // Nothing is drawn over any item (no outline or tint on the tap areas).
  // Border width, not style: Tailwind's reset gives every element `border: 0 solid`.
  const marks = await room.locator(".room-area").evaluateAll((els) => els.map((e) => { const s = getComputedStyle(e); const bw = ["Top", "Right", "Bottom", "Left"].reduce((n, k) => n + parseFloat(s[`border${k}Width`]), 0); return `${e.dataset.area}:${s.outlineStyle}/${s.backgroundColor}/${bw}px/${s.boxShadow}`; }));
  ok("no outline or tint over any item", items.every((i) => marks.some((m) => m.startsWith(`${i.slug}:`))) && marks.every((m) => /^[a-z]+:none\/rgba\(0, 0, 0, 0\)\/0px\/none$/.test(m)), [...new Set(marks)].join(", "));
  // The look each item shows, to know which edge layers should show: every object's, except the
  // own edge of an item showing a new look.
  const at = Object.fromEntries(items.map((i) => [i.slug, 0]));
  const edgesRight = (edges) => EDGE_IDS.every((id) => edges[id] === (at[id] ? "0" : "1"));
  // Tap each item inside its outline, away from its tap point: its next look loads and wipes in, and
  // the panel opens it.
  for (const it of items) {
    const p = R.onPhoto(TAPS[it.slug]);
    const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e?.closest(".room-area")?.getAttribute("data-area") ?? `${e?.tagName}.${e?.className}`; }, p);
    ok(`${it.slug}: the point tapped is on its tap area`, hit === it.slug, String(hit).slice(0, 60));
    const timing = ["curtains", "cushions"].includes(it.slug) ? frameTiming(page, 1800) : null;
    await page.mouse.click(...p);
    const clip = await R.clipOf(it.slug, "in");
    const top = await R.waitTop(it.slug, it.looks[1]);
    await R.settled(it.slug);
    at[it.slug] = 1;
    const panel = await room.locator("h3").innerText();
    const edges = await R.edges();
    ok(`tapping the ${it.slug} shows the next look`, top === it.looks[1], `${it.looks[0]} -> ${top}`);
    ok(`the new ${it.slug} wipe down over the old`, /inset\(0px 0px [1-9]/.test(clip), clip);
    ok(`tapping the ${it.slug} opens it in the panel`, panel === NAME[it.slug], panel);
    ok(`${it.slug}: the edge layers show (not the own edge of an item at a new look)`, edgesRight(edges), JSON.stringify(edges));
    if (timing) {
      const t = await timing;
      smooth(`${it.slug} change smooth`, t.over50 <= 1, `p95 ${t.p95.toFixed(1)} ms, max ${t.max.toFixed(1)} ms, frames >50ms: ${t.over50}`);
    }
  }
  const hint = await room.locator(".room-hint").evaluate((e) => Number(getComputedStyle(e).opacity));
  ok("room hint goes once an item is tapped", hint < 0.1, `opacity ${hint}`);
  // The swatches show no name (client's choice); each one's name is its aria-label.
  const swatchText = await room.locator('[role="radio"]').evaluateAll((els) => els.map((e) => e.innerText.trim()).join(""));
  ok("swatches are circles only, with no names under them", swatchText === "", swatchText);
  // The panel shows no look name either (the "In the room" box was removed at the client's request,
  // 19 Dec 2026); the swatch's aria-label and the live region name it for screen readers.
  const roomBox = await room.getByText("In the room", { exact: true }).count();
  ok('the panel has no "In the room" box', roomBox === 0, `${roomBox}`);
  // Every look of every item from its swatch, the client's own last: the layer on top is that look's
  // (none for the own), it has loaded, the live region names it, Enquire names it and View goes to the
  // item's collection (no View link for an item without one). The own look wipes the last one away.
  for (const it of items) {
    for (let n = 0; n < items.length && (await room.locator("h3").innerText()) !== NAME[it.slug]; n++) {
      await room.getByRole("button", { name: /^Next item: / }).click();
      await page.waitForTimeout(500);
    }
    const scope = room.locator(`[data-element="${it.slug}"]`);
    const item = NAME[it.slug].toLowerCase();
    const picks = [];
    for (const key of [...it.looks.slice(2), it.looks[1], it.looks[0]]) {
      const own = key === it.looks[0];
      const sw = scope.locator(`[role="radio"][data-look="${key}"]`);
      const label = await sw.getAttribute("aria-label");
      await sw.click();
      const out = own ? R.clipOf(it.slug, "out") : null;
      const top = await R.waitTop(it.slug, own ? "none" : key);
      const clipOut = out ? await out : null;
      await R.settled(it.slug);
      at[it.slug] = it.looks.indexOf(key);
      const loaded = own || (await room.locator(`img.room-layer[data-item="${it.slug}"][data-layer="${key}"]`).evaluate((e) => e.complete && e.naturalWidth > 0));
      const shown = await room.locator('[aria-live="polite"]').innerText();
      const enq = decodeURIComponent((await scope.getByRole("link", { name: "Enquire", exact: true }).getAttribute("href")) ?? "");
      const views = scope.locator("a", { hasText: /^View / });
      const view = (await views.count()) ? await views.first().getAttribute("href") : null;
      const good = top === (own ? "none" : key) && loaded && shown === `${NAME[it.slug]}: ${label}` && enq.includes(`"${label}" ${item}`) && view === COLLECTIONS[it.slug] && (!own || /inset\([1-9]/.test(clipOut));
      picks.push(good ? key : { key, top, loaded, shown, enquire: enq.split("text=")[1], view, clipOut });
    }
    ok(`${it.slug}: each swatch shows its look, names it, Enquire names it, View goes to its collection; its own wipes the last away`, picks.every((p) => typeof p === "string"), JSON.stringify(picks));
  }
  // A look stays when another item changes: for each pair, both change in turn, then both go back.
  const kept = [];
  const spot = async (it, key) => {
    await room.locator(`[data-spot="${it.slug}"]`).click();
    const top = await R.waitTop(it.slug, key);
    await R.settled(it.slug);
    return top;
  };
  for (const [a, b] of items.flatMap((a, i) => items.slice(i + 1).map((b) => [a, b]))) {
    const a1 = await spot(a, a.looks[1]);
    const b1 = await spot(b, b.looks[1]);
    const aKept = await R.topOf(a.slug);
    const a2 = await spot(a, a.looks[2] ?? "none");
    const bKept = await R.topOf(b.slug);
    const fine = a1 === a.looks[1] && b1 === b.looks[1] && aKept === a.looks[1] && a2 === (a.looks[2] ?? "none") && bKept === b.looks[1];
    kept.push(fine ? `${a.slug}+${b.slug}` : { a: a.slug, b: b.slug, a1, b1, aKept, a2, bKept });
    // Back to the client's own: the open panel is a's, then b's tap point opens b's.
    await room.locator(`[data-element="${a.slug}"] [role="radio"][data-look="${a.looks[0]}"]`).click();
    await R.waitTop(a.slug, "none");
    await R.settled(a.slug);
    await spot(b, b.looks[2] ?? "none");
    await room.locator(`[data-element="${b.slug}"] [role="radio"][data-look="${b.looks[0]}"]`).click();
    await R.waitTop(b.slug, "none");
    await R.settled(b.slug);
  }
  ok("a look stays when another item changes (every pair of items)", kept.every((k) => typeof k === "string"), JSON.stringify(kept));
  const endEdges = await R.edges();
  const endTops = await Promise.all(items.map((i) => R.topOf(i.slug)));
  ok("back at every own look, no layer shows and the edge layers are hidden", endTops.every((t) => t === "none") && Object.keys(endEdges).length === EDGE_IDS.length && Object.values(endEdges).every((o) => o === "0"), `${endTops.join(",")} ${JSON.stringify(endEdges)}`);
  const files = roomRequests.filter((p) => LAYER_FILE.test(p));
  const twice = [...new Set(files.filter((p, i) => files.indexOf(p) !== i))];
  ok("each layer and edge file is requested at most once", twice.length === 0, `${files.length} requests${twice.length ? `; twice: ${twice.join(" ")}` : ""}`);
  const oldSections = await page.locator('section[aria-labelledby="looks-title"], section[aria-labelledby="decor-title"]').count();
  ok("Our looks is merged into the room (old sections gone)", oldSections === 0, `${oldSections} old sections`);

  // No video anywhere.
  const videos = await page.locator("video").count();
  ok("no video on the page", videos === 0, `${videos} video elements`);

  // Enquiry form: errors first, then a B2B submission through the UI.
  const form = page.locator('section[aria-labelledby="enquiry-title"] form');
  await form.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await form.locator('button[type="submit"]').click();
  const errorCount = await form.locator('[role="alert"]').count();
  ok("empty form shows errors", errorCount >= 3, `${errorCount} messages`);
  await form.locator("#eq-type").selectOption("interior-designer");
  await page.waitForTimeout(600);
  const companyVisible = await form.locator("#eq-company").isVisible();
  await form.locator("#eq-company").fill("Check Studio");
  await form.locator("#eq-name").fill("UI Check");
  await form.locator("#eq-phone").fill("9811000000");
  await form.locator("#eq-interest").selectOption("curtains");
  await form.locator("#eq-message").fill("Submitted by the interaction check script.");
  await form.locator('button[type="submit"]').click();
  await page.waitForTimeout(1500);
  const sent = await page.locator('section[aria-labelledby="enquiry-title"]').innerText();
  ok("firm field appears for a business enquiry type", companyVisible);
  ok("form submits and thanks the visitor", /Thank You for Your Enquiry/.test(sent));

  // Scroll-reveal and general scrolling smoothness.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  const scrollTiming = frameTiming(page, 2500);
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 120) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(r));
    }
  });
  const st = await scrollTiming;
  smooth("scrolling smooth", st.over50 <= 3, `p95 ${st.p95.toFixed(1)} ms, max ${st.max.toFixed(1)} ms, frames >50ms: ${st.over50}`);

  const footerGap = await page.locator("footer").evaluate((el) => window.innerWidth - el.getBoundingClientRect().width - (window.innerWidth - document.documentElement.clientWidth));
  ok("footer spans the full width", Math.abs(footerGap) < 1, `${footerGap.toFixed(0)} px short`);
  const corners = await page.locator("footer").evaluate((f) => {
    const cs = getComputedStyle(f);
    return [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius].map(parseFloat);
  });
  ok("footer has rounded top corners only", corners[0] > 0 && corners[1] > 0 && corners[2] === 0 && corners[3] === 0, `${corners.join("/")} px`);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(600);
  const creditClear = await page.evaluate(() => {
    const credit = [...document.querySelectorAll("footer a")].find((a) => a.href.includes("whycreatives.in"))?.getBoundingClientRect();
    const fab = document.querySelector(".float-wa")?.getBoundingClientRect();
    if (!credit || !fab) return "missing";
    const overlap = credit.right > fab.left && credit.left < fab.right && credit.bottom > fab.top && credit.top < fab.bottom;
    return overlap ? "covered" : "clear";
  });
  ok("floating contact button doesn't cover the footer credit", creditClear === "clear", creditClear);

  // No visible text or button name on the page says "WhatsApp" (the buttons
  // show the WhatsApp icon and say "Enquire" / "Message us").
  const waText = await page.evaluate(() => {
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/whatsapp/i.test(n.textContent) && !n.parentElement.closest("script,style")) hits.push(n.textContent.trim());
    document.querySelectorAll("[aria-label]").forEach((el) => /whatsapp/i.test(el.getAttribute("aria-label")) && hits.push(el.getAttribute("aria-label")));
    return hits;
  });
  ok("no 'WhatsApp' wording on the page", waText.length === 0, waText.join(" | ") || "none");
  await page.close();
}

// Home reached from another page through a link (client-side navigation),
// then through the browser's back and forward buttons: every section must
// still appear once scrolled to.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const home = new URL("/", url).href;
  const hidden = () =>
    page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 100));
      }
      await new Promise((r) => setTimeout(r, 1000));
      return document.querySelectorAll(".js [data-reveal]:not([data-shown]), .js [data-words]:not([data-shown])").length;
    });
  await page.goto(new URL("/collection", url).href, { waitUntil: "networkidle" });
  await page.locator('nav[aria-label="Main"] a[href="/"]').click();
  await page.waitForURL(home);
  await page.waitForTimeout(800);
  const afterLink = await hidden();
  await page.goBack();
  await page.waitForTimeout(800);
  await page.goForward();
  await page.waitForURL(home);
  await page.waitForTimeout(800);
  const afterBack = await hidden();
  ok("Home shows every section after a link", afterLink === 0, `${afterLink} hidden`);
  ok("Home shows every section after back and forward", afterBack === 0, `${afterBack} hidden`);
  await page.close();
}

// Phone (4x slower CPU): menu smoothness, open and close.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const cdp = await devtools(page);
  await page.goto(url, { waitUntil: "networkidle" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.waitForTimeout(1500);
  const toggle = page.locator('button[aria-controls="mobile-menu"]');
  const menuTiming = frameTiming(page, 2400);
  await toggle.tap();
  await page.waitForTimeout(1000);
  const panel = page.locator("#mobile-menu");
  const openState = await panel.evaluate((el) => getComputedStyle(el).opacity);
  const box = await panel.boundingBox();
  await toggle.tap();
  const mt = await menuTiming;
  await page.waitForTimeout(800);
  const closedState = await panel.evaluate((el) => `${getComputedStyle(el).opacity}/${getComputedStyle(el).visibility}`);
  ok("phone menu opens and closes", openState === "1" && closedState === "0/hidden", `opacity ${openState} -> ${closedState}`);
  ok("phone menu fills the screen", box && box.height > 700, `${box?.height.toFixed(0)} px tall`);
  smooth("phone menu smooth", mt.over50 <= 1, `p95 ${mt.p95.toFixed(1)} ms, max ${mt.max.toFixed(1)} ms, frames >50ms: ${mt.over50}`);
  const words = await page.locator("h1 .word").count();
  ok("phone hero animates word by word", words >= 4, `${words} words`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok("no sideways page scroll on phone", overflow <= 0, `${overflow}px extra`);

  // Phone: the room is zoomed in (the client's choice, 19 Dec 2026): a 4:3 frame with the photo's 16:9
  // stage as tall as it and centred, so the sides are cut off. Every tap point is inside the frame and
  // clear of the others, the photo and layers are phone-sized files, a finger on each item changes it,
  // and the room causes no sideways page scroll (at 390 px and at 360 px).
  const room = page.locator('section[aria-labelledby="room-title"]');
  await room.locator(".room-frame").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  const fb = await room.locator(".room-frame").boundingBox();
  const sb = await room.locator(".room-stage").boundingBox();
  ok("phone: room frame is 4:3", Math.abs(fb.width / fb.height - 4 / 3) < 0.01, `${fb.width.toFixed(0)} x ${fb.height.toFixed(0)}`);
  const cut = [sb.x - fb.x, fb.x + fb.width - (sb.x + sb.width)];
  ok(
    "phone: the photo fills the frame's height, zoomed in and centred",
    Math.abs(sb.height - fb.height) < 1 && Math.abs(sb.width / sb.height - STACK.photo[0] / STACK.photo[1]) < 0.01 && cut[0] < 0 && Math.abs(cut[0] - cut[1]) < 1,
    `stage ${sb.width.toFixed(0)} x ${sb.height.toFixed(0)}, cut ${cut.map((c) => (-c).toFixed(1)).join(" / ")} px`,
  );
  const items = await roomItems(room);
  const R = roomTools(page, room, sb);
  const dots = await room.locator("[data-spot] > span.relative").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  // The whole 44 px tap area too, so no tap point is half cut off.
  const areas = await room.locator("[data-spot]").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  ok("phone: every tap point and its tap area are inside the frame", areas.length === items.length && areas.every(([l, t, r, b]) => l >= fb.x && r <= fb.x + fb.width && t >= fb.y && b <= fb.y + fb.height), JSON.stringify(areas.map((d) => d.map(Math.round))));
  ok("phone: every tap point is fully inside the room", dots.length === items.length && dots.every(([l, t, r, b]) => l >= fb.x && r <= fb.x + fb.width && t >= fb.y && b <= fb.y + fb.height), JSON.stringify(dots.map((d) => d.map(Math.round))));
  const spotCentres = await room.locator("[data-spot]").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }));
  const apart = Math.min(...spotCentres.flatMap((a, i) => spotCentres.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
  ok("phone: the tap points' 44 px tap areas don't overlap", spotCentres.length >= 2 && apart >= 44, `closest pair ${apart.toFixed(0)} px apart`);
  const phoneFile = await room.locator("img.room-photo").first().evaluate((e) => e.currentSrc.split("/").pop());
  ok("phone: the room photo is a phone-sized file", /-(640|960|1280)\.webp$/.test(phoneFile), phoneFile);
  // A finger on each item changes it; its layer is a phone-sized file too.
  const fingers = [];
  for (const it of items) {
    await page.touchscreen.tap(...R.onPhoto(TAPS[it.slug]));
    const top = await R.waitTop(it.slug, it.looks[1], 8000);
    await R.settled(it.slug);
    const file = await room.locator(`img.room-layer[data-item="${it.slug}"][data-layer="${it.looks[1]}"]`).evaluate((e) => e.currentSrc.split("/").slice(-2).join("/")).catch(() => "none");
    fingers.push(top === it.looks[1] && /-(640|960|1280)\.webp$/.test(file) ? file : { item: it.slug, top, file });
  }
  ok("phone: a finger on each item changes it, and its layer is a phone-sized file", fingers.every((f) => typeof f === "string"), JSON.stringify(fingers));
  const edgeFiles = await room.locator("img.room-layer[data-edge]").evaluateAll((els) => els.map((e) => e.currentSrc.split("/").pop()));
  ok("phone: the edge layers are phone-sized files", edgeFiles.length === EDGE_IDS.length && edgeFiles.every((f) => /-(640|960|1280)\.webp$/.test(f)), edgeFiles.join(", "));
  const roomOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok("phone: room causes no sideways page scroll", roomOverflow <= 0, `${roomOverflow}px extra`);
  {
    const small = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    await small.goto(url, { waitUntil: "networkidle" });
    await small.locator('section[aria-labelledby="room-title"] .room-frame').scrollIntoViewIfNeeded();
    await small.waitForTimeout(1200);
    const extra = await small.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok("phone 360 px: room causes no sideways page scroll", extra <= 0, `${extra}px extra`);
    await small.close();
  }

  // Phone: the category row scrolls sideways only. Scrolling the page with
  // a finger on the cards used to move the cards up and down in their row.
  const catRow = page.locator(".cat-row");
  await catRow.scrollIntoViewIfNeeded();
  const rb = await catRow.boundingBox();
  await page.mouse.move(rb.x + 80, rb.y + 150);
  // Mobile WebKit has no wheel input in Playwright; there only the style is checked.
  await page.mouse.wheel(0, 80).catch(() => {});
  await page.waitForTimeout(1600);
  const rowState = await catRow.evaluate((el) => ({ y: el.scrollTop, oy: getComputedStyle(el).overflowY, extra: el.scrollHeight - el.clientHeight }));
  ok("phone category row never scrolls up and down", rowState.y === 0 && rowState.oy === "hidden", `scrollTop ${rowState.y}, overflow-y ${rowState.oy}`);
  await page.close();
}

// About Us (desktop, 4x slower CPU): the header sits on the photo, the
// photo drifts with the scroll (scroll-driven animation), every section and
// photo is uncovered once scrolled to, and scrolling stays smooth.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const cdp = await devtools(page);
  const res = await page.goto(new URL("/about", url).href, { waitUntil: "networkidle" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.waitForTimeout(1200);
  const top = await page.evaluate(() => ({
    header: getComputedStyle(document.querySelector("header")).backgroundColor,
    h1: document.querySelector("h1")?.textContent.replace(/\s+/g, " ").trim(),
    heroImg: document.querySelector(".page-hero-img")?.complete,
    scrollDriven: CSS.supports("animation-timeline: scroll()") ? getComputedStyle(document.querySelector(".page-hero-media")).animationName : "not supported",
  }));
  ok("About Us page loads with its photo header", res.status() === 200 && top.heroImg && /Thoughtful Furnishings/.test(top.h1), `"${top.h1}"`);
  ok("header is transparent over the About Us photo", top.header === "rgba(0, 0, 0, 0)", top.header);
  ok("About Us photo drifts with the scroll", top.scrollDriven === "page-hero-drift" || top.scrollDriven === "not supported", top.scrollDriven);

  const scrollTiming = frameTiming(page, 3500);
  const after = await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 30) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(r));
    }
    await new Promise((r) => setTimeout(r, 2200));
    const covers = [...document.querySelectorAll(".img-reveal")].filter((el) => getComputedStyle(el, "::after").transform !== "matrix(1, 0, 0, 0, 0, 0)").length;
    return {
      hidden: document.querySelectorAll(".js [data-reveal]:not([data-shown]), .js [data-words]:not([data-shown])").length,
      covers,
      header: getComputedStyle(document.querySelector("header")).backgroundColor,
    };
  });
  const st = await scrollTiming;
  ok("About Us shows every section once scrolled", after.hidden === 0, `${after.hidden} hidden`);
  ok("About Us photos are uncovered once scrolled", after.covers === 0, `${after.covers} still covered`);
  smooth("About Us scrolling smooth", st.over50 <= 2, `p95 ${st.p95.toFixed(1)} ms, max ${st.max.toFixed(1)} ms, frames >50ms: ${st.over50}`);
  ok("header turns solid after scrolling", after.header !== "rgba(0, 0, 0, 0)", after.header);

  const tiles = await page.$$eval(".about-tile", (els) => els.map((a) => a.getAttribute("href")));
  ok("About Us links to every collection", tiles.length >= 5 && tiles.every((h) => h.startsWith("/collection/")), tiles.join(", "));
  const nav = await page.$$eval('nav[aria-label="Main"] a', (els) => els.map((a) => a.textContent.trim()));
  ok("menu shows About Us instead of Gallery", nav.includes("About Us") && !nav.includes("Gallery"), nav.join(" · "));
  const waText = await page.evaluate(() => {
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/whatsapp/i.test(n.textContent) && !n.parentElement.closest("script,style")) hits.push(n.textContent.trim());
    document.querySelectorAll("[aria-label]").forEach((el) => /whatsapp/i.test(el.getAttribute("aria-label")) && hits.push(el.getAttribute("aria-label")));
    return hits;
  });
  ok("About Us has no 'WhatsApp' wording", waText.length === 0, waText.join(" | ") || "none");
  const gallery = await page.goto(new URL("/gallery", url).href);
  ok("old Gallery page is gone", gallery.status() === 404, `status ${gallery.status()}`);
  await page.close();
}

// About Us on a phone: no sideways scroll, every section shows.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(new URL("/about", url).href, { waitUntil: "networkidle" });
  const r = await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 300) {
      window.scrollTo(0, y);
      await new Promise((res) => setTimeout(res, 120));
    }
    await new Promise((res) => setTimeout(res, 2000));
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      hidden: document.querySelectorAll(".js [data-reveal]:not([data-shown]), .js [data-words]:not([data-shown])").length,
    };
  });
  ok("About Us on phone: no sideways scroll, all sections shown", r.overflow <= 0 && r.hidden === 0, `${r.overflow}px extra, ${r.hidden} hidden`);
  await page.close();
}

// Contact: every way to reach the showroom links to the right place, the
// cards respond to hover, and the enquiry form sends with source "contact".
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(new URL("/contact", url).href, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const hrefs = await page.$$eval(".contact-option", (els) => els.map((a) => a.getAttribute("href")));
  const has = (re) => hrefs.some((h) => re.test(h));
  ok("contact: message, call and directions links", has(/^https:\/\/wa\.me\/\d+/) && has(/^tel:\+\d+/) && has(/^https:\/\/maps\.app\.goo\.gl\//), hrefs.map((h) => h.split("?")[0]).join(", "));
  const card = page.locator(".contact-option").nth(1);
  const before = await card.evaluate((el) => getComputedStyle(el).backgroundColor);
  await card.hover();
  await page.waitForTimeout(700);
  const after = await card.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, t: getComputedStyle(el).transform }));
  ok("contact cards lift and turn white on hover", after.bg !== before && after.t !== "none", `${before} -> ${after.bg}, ${after.t}`);
  const address = await page.locator("main address").innerText();
  ok("contact shows the showroom address and GSTIN", /Kirti Nagar/.test(address) && (await page.getByText(/^GSTIN /).first().isVisible()), address.replace(/\n/g, ", "));

  let sent = null;
  page.on("request", (r) => r.url().endsWith("/api/enquiry") && r.method() === "POST" && (sent = r.postDataJSON()));
  await page.selectOption("#eq-type", "homeowner");
  await page.fill("#eq-name", "UI Check");
  await page.fill("#eq-phone", "9876543210");
  await page.getByRole("button", { name: "Send enquiry" }).click();
  await page.getByText("Thank You for Your Enquiry").waitFor({ timeout: 8000 }).catch(() => {});
  const thanked = await page.getByText("Thank You for Your Enquiry").isVisible();
  ok("contact form sends and thanks the visitor", thanked && sent?.source === "contact", `source "${sent?.source}"`);
  const waText = await page.evaluate(() => {
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/whatsapp/i.test(n.textContent) && !n.parentElement.closest("script,style")) hits.push(n.textContent.trim());
    document.querySelectorAll("[aria-label]").forEach((el) => /whatsapp/i.test(el.getAttribute("aria-label")) && hits.push(el.getAttribute("aria-label")));
    return hits;
  });
  ok("contact has no 'WhatsApp' wording", waText.length === 0, waText.join(" | ") || "none");
  await page.close();
}

// Collection: every page of the tree is there and unknown ones are not.
// Every page has the collection tree (sidebar on desktop, "Browse
// collections" on phones) with threads to the current page; a page with
// types inside lists them as cards; a page with no types inside shows its
// designs, which open in the viewer (opens, zooms, steps, closes smoothly).
// Nothing says "WhatsApp".
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const routes = ["/collection", "/collection/upholstery-fabric", "/collection/upholstery-fabric/fabrics/velvet", "/collection/curtains-blinds/curtains/blackouts", "/collection/curtains-blinds/blinds/roller", "/collection/carpets-mats/mats", "/collection/wallpaper", "/collection/cushions"];
  const statuses = [];
  for (const r of routes) statuses.push((await page.goto(new URL(r, url).href)).status());
  const missing = (await page.goto(new URL("/collection/upholstery-fabric/nope", url).href)).status();
  ok("collection pages load, unknown ones are 404", statuses.every((s) => s === 200) && missing === 404, `${statuses.join(",")} / ${missing}`);

  await page.goto(new URL("/collection", url).href, { waitUntil: "networkidle" });
  const header = await page.evaluate(() => getComputedStyle(document.querySelector("header")).backgroundColor);
  ok("header is transparent over the Collection photo", header === "rgba(0, 0, 0, 0)", header);
  const index = await page.evaluate(() => ({
    cards: document.querySelectorAll("main a.type-card").length,
    described: [...document.querySelectorAll("main a.type-card")].filter((a) => a.querySelectorAll("span span").length >= 3).length,
    products: document.querySelectorAll(".product-card").length,
    steps: document.querySelectorAll('section[aria-label="How to browse"] li').length,
    tree: document.querySelectorAll("aside .tree-root > .tree-item").length,
  }));
  ok("Collection page: every collection described, how to browse, the tree, no product wall", index.cards >= 5 && index.described === index.cards && index.products === 0 && index.steps === 3 && index.tree === index.cards, JSON.stringify(index));

  await page.goto(new URL("/collection/curtains-blinds/curtains/sheer/organza", url).href, { waitUntil: "networkidle" });
  const where = await page.evaluate(() => ({
    here: document.querySelector('aside a[aria-current="page"]')?.firstElementChild?.textContent,
    path: [...document.querySelectorAll("aside .tree-item.on-path > div > a")].map((a) => a.firstElementChild.textContent),
    redThread: getComputedStyle(document.querySelector("aside .tree-branch > .tree-item.on-path"), "::after").backgroundColor,
    h1: document.querySelector("main h1")?.textContent,
    desc: document.querySelector("main h1 + p")?.textContent ?? "",
    crumbs: document.querySelectorAll('nav[aria-label="Breadcrumb"] li').length,
  }));
  ok("tree marks where you are, with red threads down to it", where.here === "Organza" && where.path.join(">") === "Curtains & Blinds>Curtains>Sheer>Organza" && where.redThread === "rgb(225, 1, 1)", `${where.path.join(" > ")}, ${where.redThread}`);
  ok("page shows its heading, a description and the breadcrumb", where.h1 === "Organza Sheer Curtains" && where.desc.length > 10 && where.crumbs === 5, `"${where.desc}"`);

  const kids = page.locator("aside .tree-root > .tree-item").first().locator(":scope > .tree-kids");
  const closedH = await kids.evaluate((el) => el.getBoundingClientRect().height);
  await page.locator("aside").getByRole("button", { name: "Open Upholstery" }).click();
  await page.waitForTimeout(120);
  const midH = await kids.evaluate((el) => el.getBoundingClientRect().height);
  await page.waitForTimeout(700);
  const openH = await kids.evaluate((el) => el.getBoundingClientRect().height);
  await page.locator("aside").getByRole("button", { name: "Close Upholstery" }).click();
  await page.waitForTimeout(700);
  const shutH = await kids.evaluate((el) => el.getBoundingClientRect().height);
  ok("tree branches slide open and shut", closedH === 0 && midH > 0 && midH <= openH && openH > 40 && shutH === 0, `${closedH} -> ${midH.toFixed(0)} -> ${openH.toFixed(0)} -> ${shutH}`);

  await page.goto(new URL("/collection/curtains-blinds/curtains", url).href, { waitUntil: "networkidle" });
  const typeCards = await page.$$eval("main a.type-card", (els) => els.map((a) => a.getAttribute("href")));
  const noProducts = (await page.locator(".product-card").count()) === 0;
  ok("a page with types lists them as cards (no designs mixed in)", typeCards.length === 4 && noProducts && typeCards.every((h) => h.startsWith("/collection/curtains-blinds/curtains/")), `${typeCards.length} cards`);

  // Viewer on a page with designs
  await page.goto(new URL("/collection/wallpaper", url).href, { waitUntil: "networkidle" });
  const designsShown = await page.locator(".product-card").count();
  await page.locator(".product-card").nth(1).click();
  const dlg = page.locator("dialog[open]");
  await dlg.waitFor({ timeout: 3000 }).catch(() => {});
  const name1 = await dlg.locator("h3").textContent().catch(() => null);
  await dlg.getByRole("button", { name: "Zoom in" }).click({ position: { x: 60, y: 60 } });
  await page.waitForTimeout(600);
  const zoomed = await dlg.locator("img[style*='scale']").count();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  const sliding = await dlg.locator(".viewer-photo-step").count();
  await page.waitForTimeout(350);
  const name2 = await dlg.locator("h3").textContent().catch(() => null);
  await dlg.getByRole("button", { name: "Previous product" }).click();
  const name3 = await dlg.locator("h3").textContent().catch(() => null);
  ok("viewer opens, zooms on tap, steps with keys and arrows (photo slides in)", designsShown > 0 && !!name1 && zoomed > 0 && sliding === 1 && name2 !== name1 && name3 === name1, `${name1} -> ${name2} -> ${name3}, zoom ${zoomed}`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  const fading = await page.locator("dialog[open][data-closing]").count();
  await page.waitForTimeout(500);
  ok("viewer fades out and closes with Esc", fading === 1 && (await page.locator("dialog[open]").count()) === 0, `closing state seen: ${fading === 1}`);
  await page.close();
}
{
  // Phone: the "Browse collections" bar slides the tree open, type cards
  // are compact rows, nothing scrolls sideways, photos are never cropped,
  // and the viewer fills the screen.
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(new URL("/collection/curtains-blinds", url).href, { waitUntil: "networkidle" });
  const cards = await page.$$eval("main a.type-card", (els) => els.map((a) => { const r = a.querySelector(".img-reveal").getBoundingClientRect(); return { href: a.getAttribute("href"), w: r.width, ratio: r.width / r.height }; }));
  ok("category page cards lead to its types, with the desktop photo shape on a phone (16:10, full width)", cards.length === 2 && cards.every((c) => c.href.startsWith("/collection/curtains-blinds/") && c.w > 300 && Math.abs(c.ratio - 1.6) < 0.03), cards.map((c) => `${c.href} ${c.w.toFixed(0)}px ${c.ratio.toFixed(2)}`).join(", "));
  // Every type card photo keeps the shape it has on a desktop, at every width.
  const shapes = [];
  for (const [path, want] of [["/collection/upholstery-fabric/fabrics", 4 / 3], ["/collection/curtains-blinds/curtains", 1.6]]) {
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(new URL(path, url).href, { waitUntil: "networkidle" });
      const ratios = await page.$$eval("main a.type-card .img-reveal", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.width / r.height; }));
      shapes.push({ path, width, ok: ratios.length > 0 && ratios.every((x) => Math.abs(x - want) < 0.03), ratios: ratios.slice(0, 2).map((x) => x.toFixed(2)).join("/") });
    }
  }
  ok("type card photos keep one shape at 390, 768 and 1440 px", shapes.every((s) => s.ok), shapes.map((s) => `${s.path.split("/").pop()}@${s.width}:${s.ratios}`).join(" "));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(new URL("/collection/curtains-blinds", url).href, { waitUntil: "networkidle" });
  const crumbs = await page.$$eval('nav[aria-label="Breadcrumb"] a', (els) => els.map((a) => a.getAttribute("href")));
  ok("breadcrumbs lead back to Collection", crumbs.includes("/collection"), crumbs.join(", "));
  const menu = page.locator(".collection-menu");
  const label = (await menu.locator("button").first().innerText()).replace(/\s+/g, " ");
  await menu.locator("button").first().tap();
  await page.waitForTimeout(150);
  const mid = await menu.locator(":scope > .tree-kids").evaluate((el) => el.getBoundingClientRect().height);
  await page.waitForTimeout(600);
  const full = await menu.locator(":scope > .tree-kids").evaluate((el) => el.getBoundingClientRect().height);
  const links = await menu.locator("a").count();
  ok("phone: Browse collections says where you are and slides the tree open", /You are in: Curtains & Blinds/.test(label) && mid > 0 && mid <= full && full > 200 && links >= 5, `${mid.toFixed(0)} -> ${full.toFixed(0)} px, ${links} links`);
  await menu.locator("button").first().tap();
  await page.waitForTimeout(600);

  await page.goto(new URL("/collection/curtains-blinds/curtains/sheer/organza", url).href, { waitUntil: "networkidle" });
  const r = await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 300) {
      window.scrollTo(0, y);
      await new Promise((res) => setTimeout(res, 100));
    }
    await new Promise((res) => setTimeout(res, 1500));
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/whatsapp/i.test(n.textContent) && !n.parentElement.closest("script,style")) hits.push(n.textContent.trim());
    document.querySelectorAll("[aria-label]").forEach((el) => /whatsapp/i.test(el.getAttribute("aria-label")) && hits.push(el.getAttribute("aria-label")));
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      hidden: document.querySelectorAll(".js [data-reveal]:not([data-shown]), .js [data-words]:not([data-shown])").length,
      cropped: [...document.querySelectorAll(".product-img")].filter((i) => getComputedStyle(i).objectFit === "cover" && Math.abs(i.naturalWidth / i.naturalHeight - 0.8) > 0.02 && i.naturalWidth).length,
      hits,
    };
  });
  ok("collection on phone: no sideways scroll, all sections shown", r.overflow <= 0 && r.hidden === 0, `${r.overflow}px extra, ${r.hidden} hidden`);
  ok("collection photos are never cropped", r.cropped === 0, `${r.cropped} cropped`);
  ok("collection has no 'WhatsApp' wording", r.hits.length === 0, r.hits.join(" | ") || "none");
  await page.locator(".product-card").first().tap();
  await page.waitForTimeout(800);
  // Compared with the visible area (WebKit's phone emulation shows 384 of the 390 px).
  const box = await page.evaluate(() => {
    const r = document.querySelector("dialog[open]")?.getBoundingClientRect().toJSON();
    return r && { ...r, vw: window.visualViewport.width, vh: window.visualViewport.height };
  });
  ok("viewer fills the phone screen", box && box.top <= 0 && box.height >= box.vh - 1 && box.width >= box.vw - 1, box ? `${box.width}x${box.height} of ${box.vw}x${box.vh}` : "not open");
  const enq = await page.locator("dialog[open] a", { hasText: "Enquire" }).getAttribute("href");
  ok("viewer Enquire opens a message about that design", /^https:\/\/wa\.me\/\d+\?text=/.test(enq ?? ""), (enq ?? "").split("?")[0]);
  await page.close();
}

// Logo: the client's logo at the top (colour; white-and-red over photos)
// and in the footer (grey, no colour), with no background box.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(new URL("/about", url).href, { waitUntil: "networkidle" });
  const top = await page.evaluate(() => [...document.querySelectorAll("header img")].map((i) => ({ src: i.getAttribute("src"), op: getComputedStyle(i).opacity, ok: i.complete && i.naturalWidth > 0 })));
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(800);
  const scrolled = await page.evaluate(() => [...document.querySelectorAll("header img")].map((i) => getComputedStyle(i).opacity));
  // The footer logo is lazy-loaded: bring it into view before reading it.
  await page.locator("footer img").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector("footer img")?.complete, null, { timeout: 5000 }).catch(() => {});
  const foot = await page.evaluate(() => {
    const i = document.querySelector("footer img");
    const reds = [...document.querySelectorAll("footer *")].filter((el) => {
      const c = getComputedStyle(el);
      return [c.color, c.backgroundColor].some((v) => /rgb\((2[0-5]\d|1[6-9]\d), (\d|[1-5]\d), (\d|[1-5]\d)\)/.test(v));
    }).length;
    return { src: i?.getAttribute("src"), ok: !!i && i.complete && i.naturalWidth > 0, alt: i?.alt, reds };
  });
  ok("header shows the logo, light over the photo and in colour once scrolled", top.length === 2 && top.every((t) => t.ok) && top[0].op === "0" && top[1].op === "1" && scrolled[0] === "1" && scrolled[1] === "0", JSON.stringify(top.map((t) => `${t.src} ${t.op}`)));
  ok("footer shows the real logo (white and red, on the dark footer)", foot.ok && /logo-light/.test(foot.src) && foot.alt.length > 0 && foot.reds === 0, JSON.stringify(foot));
  await page.close();
}

await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
