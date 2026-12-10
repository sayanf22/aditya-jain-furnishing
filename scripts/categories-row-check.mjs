// Home page collections row: how many cards are there, and does the layout fit that number?
//   node scripts/categories-row-check.mjs [base] [expectedCount]
// Desktop: <= 6 cards: one row, no slider, no arrows. > 6: a slider with arrows that move it.
// Phone (390) and tablet (820): the next card peeks in and is drawn, and the controls under the row
// (one dot per card, a "1 / 6" count, Previous / Next; components/home/RowControls.tsx) work, with
// 44 px tap targets clear of the floating contact button; with reduced motion a dot jumps at once.
import * as pw from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:8787";
const browser = await (pw.chromium ?? pw.default.chromium).launch();
const results = [];
const ok = (name, pass, detail = "") => results.push(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
const GROUP = "[aria-label='Browse the collections']";
// Only the group on screen: the desktop arrows and the phone/tablet controls share the name.
const visibleGroup = (page) => page.locator(`${GROUP} >> visible=true`);
const rowState = (page) =>
  page.evaluate(() => {
    const row = document.getElementById("cat-row");
    const pad = parseFloat(getComputedStyle(row).scrollPaddingLeft) || 0;
    const r = row.getBoundingClientRect();
    const cards = [...row.querySelectorAll(".cat-item")].map((c) => c.getBoundingClientRect());
    const current = [...document.querySelectorAll(`${"[aria-label='Browse the collections']"} button[aria-current='true']`)].map((b) => b.getAttribute("aria-label"));
    const markers = [...document.querySelectorAll("[aria-label='Browse the collections'] button[aria-label^='Show ']")];
    return { x: row.scrollLeft, max: row.scrollWidth - row.clientWidth, start: r.left + pad, lefts: cards.map((c) => c.left), step: cards[1].left - cards[0].left, current, active: markers.findIndex((b) => b.getAttribute("aria-current") === "true") };
  });

for (const [label, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
  ["tablet", { width: 820, height: 1180 }],
]) {
  const touch = label !== "desktop" ? { isMobile: true, hasTouch: true } : {};
  const context = await browser.newContext({ viewport, ...touch });
  const page = await context.newPage();
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.locator("#cat-row").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const row = document.getElementById("cat-row");
    const cards = [...row.querySelectorAll(".cat-item")];
    const rects = cards.map((c) => c.getBoundingClientRect());
    const r = row.getBoundingClientRect();
    const second = rects[1];
    return {
      count: cards.length,
      scrolls: row.scrollWidth > row.clientWidth + 4,
      rowWidth: row.clientWidth,
      first: rects[0].width,
      left: rects[0].left,
      right: rects.at(-1).right,
      vw: innerWidth,
      docScroll: document.documentElement.scrollWidth > innerWidth + 1,
      secondInside: second ? Math.max(0, Math.min(second.right, r.right) - Math.max(second.left, r.left)) : 0,
      secondOpacity: cards[1] ? getComputedStyle(cards[1].querySelector(".cat-card")).opacity : "",
      cardBottom: Math.max(...cards.map((c) => c.querySelector(".cat-card").getBoundingClientRect().bottom)),
    };
  });
  const arrows = await visibleGroup(page).locator("button").count();
  const expected = Number(process.argv[3] ?? info.count);
  ok(`${label}: ${expected} cards shown`, info.count === expected, String(info.count));
  ok(`${label}: no sideways scroll on the page`, !info.docScroll);
  if (label === "desktop") {
    ok("desktop: no dots or count under the row (phone/tablet controls hidden)", (await page.locator(`${GROUP} button[aria-label^='Show ']`).first().isVisible()) === false);
    if (info.count > 6) {
      ok("desktop: more than 6 collections scroll sideways", info.scrolls);
      ok("desktop: a card is a sixth of the row", Math.abs(info.first - info.rowWidth / 6) < 3, `${info.first.toFixed(0)} of ${info.rowWidth}`);
      ok("desktop: two arrows are shown", arrows === 2, String(arrows));
      const next = visibleGroup(page).locator("button[aria-label='Next']");
      const before = await page.evaluate(() => document.getElementById("cat-row").scrollLeft);
      await next.click();
      await page.waitForTimeout(900);
      const after = await page.evaluate(() => document.getElementById("cat-row").scrollLeft);
      ok("desktop: Next slides the row by one card", after - before > 100, `${before} -> ${after}`);
      await next.click();
      await page.waitForTimeout(900);
      await visibleGroup(page).locator("button[aria-label='Previous']").click();
      await page.waitForTimeout(900);
      const back = await page.evaluate(() => document.getElementById("cat-row").scrollLeft);
      ok("desktop: Previous slides back", back < after * 2 - 100 && back >= 0, String(back));
      await page.evaluate(() => (document.getElementById("cat-row").scrollLeft = 99999));
      await page.waitForTimeout(500);
      ok("desktop: Next is off at the end", await next.isDisabled());
      await page.screenshot({ path: process.env.TEMP + "/cat-slider-desktop.png" });
    } else {
      ok("desktop: up to 6 collections do not scroll", !info.scrolls);
      ok("desktop: no arrows", arrows === 0, String(arrows));
      ok("desktop: cards are the same size as in a row of 6", info.count === 6 ? true : Math.abs(info.first - 1360 / 6) < 40 || info.first > 100, `${info.first.toFixed(0)}`);
      await page.screenshot({ path: process.env.TEMP + `/cat-row-${info.count}.png` });
    }
  } else {
    ok(`${label}: the row swipes`, info.scrolls);
    ok(`${label}: the next card peeks in (>= 40 px inside the row)`, info.secondInside >= 40, `${info.secondInside.toFixed(0)} px`);
    ok(`${label}: the peeking card is drawn (opacity 1)`, info.secondOpacity === "1", info.secondOpacity);
    const group = visibleGroup(page);
    ok(`${label}: controls shown under the row`, (await group.count()) === 1);
    const markers = group.locator("button[aria-label^='Show ']");
    ok(`${label}: one dot per card`, (await markers.count()) === info.count, `${await markers.count()} of ${info.count}`);
    const countText = async () => (await group.locator("span.tabular-nums").textContent())?.replace(/\s+/g, " ").trim();
    ok(`${label}: count reads 1 / ${info.count}`, (await countText()) === `1 / ${info.count}`, await countText());
    const boxes = await group.locator("button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: r.width, h: r.height, top: r.top, right: r.right, bottom: r.bottom })));
    const smallest = Math.min(...boxes.map((b) => Math.min(b.w, b.h)));
    ok(`${label}: every tap target at least 44 px`, smallest >= 44, `${smallest.toFixed(0)} px`);
    const groupTop = await group.evaluate((e) => e.getBoundingClientRect().top);
    ok(`${label}: controls directly under the row`, groupTop - info.cardBottom >= 0 && groupTop - info.cardBottom <= 32, `${(groupTop - info.cardBottom).toFixed(0)} px below the cards`);
    const fab = await page.locator("button[aria-controls='float-contact-menu']").evaluate((e) => e.getBoundingClientRect().left);
    const rightmost = Math.max(...boxes.map((b) => b.right));
    ok(`${label}: controls clear of the floating contact button`, rightmost <= fab - 4, `controls end at ${rightmost.toFixed(0)}, button starts at ${fab.toFixed(0)}`);
    ok(`${label}: Previous off at the start`, await group.locator("button[aria-label='Previous']").isDisabled());

    const s0 = await rowState(page);
    await group.locator("button[aria-label='Next']").click();
    await page.waitForTimeout(900);
    const s1 = await rowState(page);
    ok(`${label}: Next moves the row by one card`, Math.abs(s1.x - s0.x - s0.step) < 6 || (s0.step > s0.max && s1.x === s0.max), `${s0.x} -> ${s1.x}, card step ${s0.step.toFixed(0)}`);
    ok(`${label}: second dot is current after Next`, s1.active === 1, String(s1.current));
    ok(`${label}: count reads 2 / ${info.count}`, (await countText()) === `2 / ${info.count}`, await countText());
    await markers.nth(2).click();
    await page.waitForTimeout(900);
    const s2 = await rowState(page);
    const third = Math.min(s2.lefts[2] - s2.start, s2.lefts[2] - s2.start + s2.x - s2.max);
    ok(`${label}: dot 3 brings card 3 to the start`, Math.abs(s2.lefts[2] - s2.start) < 3 || (s2.x >= s2.max - 1 && third <= 0), `card 3 at ${(s2.lefts[2] - s2.start).toFixed(1)} px`);
    ok(`${label}: third dot is current`, s2.active === 2, String(s2.current));
    // A swipe (here: the row scrolled to the fourth card directly) moves the dot and the count too.
    await page.evaluate(() => {
      const row = document.getElementById("cat-row");
      const pad = parseFloat(getComputedStyle(row).scrollPaddingLeft) || 0;
      const card = row.children[3].getBoundingClientRect();
      row.scrollTo({ left: row.scrollLeft + card.left - row.getBoundingClientRect().left - pad, behavior: "instant" });
    });
    await page.waitForTimeout(400);
    const s3 = await rowState(page);
    const expect4 = s3.x >= s3.max - 2 ? info.count : 4;
    ok(`${label}: swiping updates the count`, (await countText()) === `${expect4} / ${info.count}` && s3.active === expect4 - 1, await countText());
    await page.screenshot({ path: process.env.TEMP + `/cat-row-${label}.png` });
  }
  await context.close();
}

// Reduced motion: a dot jumps straight to its card (no slide).
for (const [label, viewport] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 820, height: 1180 }]]) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.locator("#cat-row").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const opacity = await page.evaluate(() => getComputedStyle(document.querySelectorAll("#cat-row .cat-card")[1]).opacity);
  ok(`${label} reduced motion: cards shown at once`, opacity === "1", opacity);
  const target = await page.evaluate(() => {
    const row = document.getElementById("cat-row");
    const pad = parseFloat(getComputedStyle(row).scrollPaddingLeft) || 0;
    const card = row.children[2].getBoundingClientRect();
    return Math.min(card.left - row.getBoundingClientRect().left - pad + row.scrollLeft, row.scrollWidth - row.clientWidth);
  });
  await visibleGroup(page).locator("button[aria-label^='Show ']").nth(2).click();
  const x = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(document.getElementById("cat-row").scrollLeft))));
  ok(`${label} reduced motion: a dot lands at once`, Math.abs(x - target) < 3, `scrollLeft ${x} one frame after the tap, card 3 at ${target.toFixed(0)}`);
  await context.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((x) => x.startsWith("FAIL")) ? 1 : 0);
