// Whole-site audit of every public page (from /sitemap.xml) at ten screen widths and for SEO.
//   node scripts/site-audit.mjs [url] [--quick]
//   default url: http://localhost:8787/ (a production build); --quick: 4 widths, no scroll-through.
//
// Per page and width: sideways page scroll, anything wider than the screen, broken images, console
// errors, and (on phones) tap targets under 32 px that are not links inside running text.
// Per page: title and description length, canonical, Open Graph and Twitter tags, one h1, html lang,
// viewport, JSON-LD that parses, images without alt, links and buttons without a name, noindex.
// Exit code 1 when anything is reported.
import { chromium } from "@playwright/test";

const base = new URL(process.argv.find((a) => /^https?:/.test(a)) ?? "http://localhost:8787/");
const quick = process.argv.includes("--quick");
const WIDTHS = quick ? [360, 390, 768, 1440] : [320, 360, 390, 414, 768, 1024, 1280, 1440, 1920, 2560];
const origin = base.origin;

async function pages() {
  const res = await fetch(new URL("/sitemap.xml", origin));
  const xml = await res.text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  // The sitemap names the live host; keep only the paths.
  const limit = Number(process.argv.find((a) => a.startsWith("--limit="))?.slice(8) ?? (quick ? 6 : 40));
  return [...new Set(urls)].slice(0, limit);
}

const issues = [];
const note = (page, width, kind, detail) => issues.push({ page, width, kind, detail });

const browser = await chromium.launch();
const list = await pages();
console.log(`${list.length} pages, ${WIDTHS.length} widths`);

for (const path of list) {
  // ---- layout at every width
  for (const w of WIDTHS) {
    const phone = w <= 430;
    const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource|favicon|beacon|insights|turnstile/i.test(m.text()) && errors.push(m.text()));
    try {
      await page.goto(new URL(path, origin).href, { waitUntil: "load", timeout: 60000 });
      if (!quick) {
        const total = await page.evaluate(() => document.body.scrollHeight);
        for (let y = 0; y < total; y += 700) {
          await page.evaluate((t) => window.scrollTo(0, t), y);
          await page.waitForTimeout(60);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      await page.waitForTimeout(500);
      const r = await page.evaluate(
        ([vw, isPhone]) => {
          const out = { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [], broken: [], small: [] };
          for (const el of document.querySelectorAll("body *")) {
            const b = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (cs.position === "fixed" || cs.display === "none" || cs.visibility === "hidden" || b.width === 0) continue;
            // Inside a sideways scroller or clipped box a wide child is on purpose.
            let clipped = false;
            for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
              const ov = getComputedStyle(p).overflowX;
              if (ov === "auto" || ov === "scroll" || ov === "hidden" || ov === "clip") {
                clipped = true;
                break;
              }
            }
            if (!clipped && b.right > vw + 1 && b.left < vw && out.wide.length < 4) out.wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} right ${Math.round(b.right)}`);
          }
          for (const img of document.images) {
            const b = img.getBoundingClientRect();
            if (img.complete && img.naturalWidth === 0 && img.currentSrc && b.width > 0 && out.broken.length < 4) out.broken.push(img.currentSrc.split("/").slice(-2).join("/"));
          }
          if (isPhone) {
            for (const el of document.querySelectorAll("a[href], button, [role=button], [role=radio], summary, select, input:not([type=hidden]), textarea")) {
              const b = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              if (b.width === 0 || b.height === 0 || cs.visibility === "hidden" || el.closest("[inert],[hidden],[aria-hidden=true]")) continue;
              if (b.bottom < 0 || b.top > document.documentElement.scrollHeight) continue;
              // A link inside running text is judged by the text, not by its box.
              const inText = el.tagName === "A" && el.closest("p, li") && getComputedStyle(el).display === "inline";
              if (inText || Math.min(b.width, b.height) >= 32) continue;
              // The real touch area also counts what a rule adds around the element (a pseudo-element): ask
              // the browser what is under the points 21 px above and below the centre.
              el.scrollIntoView({ block: "center", behavior: "instant" });
              const nb = el.getBoundingClientRect();
              const cx = nb.left + nb.width / 2;
              const cy = nb.top + nb.height / 2;
              const hits = (y) => {
                if (y < 0 || y > window.innerHeight) return false;
                const t = document.elementFromPoint(cx, y);
                return !!t && (t === el || el.contains(t));
              };
              // A "stretched" link (its ::after fills a card) is as big as that card.
              const after = getComputedStyle(el, "::after");
              const stretched = after.position === "absolute" && parseFloat(after.width) >= 44 && parseFloat(after.height) >= 44;
              const tall = stretched || b.height >= 32 || (hits(cy - 21) && hits(cy + 21));
              if (!(tall && (stretched || b.width >= 24)) && out.small.length < 6) out.small.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
            }
          }
          return out;
        },
        [w, phone],
      );
      if (r.overflow > 0) note(path, w, "sideways scroll", `${r.overflow}px`);
      if (r.wide.length) note(path, w, "wider than screen", r.wide.join("; "));
      if (r.broken.length) note(path, w, "broken image", r.broken.join(", "));
      if (r.small.length) note(path, w, "small tap target", r.small.join("; "));
      if (errors.length) note(path, w, "console error", errors.slice(0, 2).join(" | ").slice(0, 200));
    } catch (e) {
      note(path, w, "load failed", String(e).slice(0, 160));
    }
    await ctx.close();
  }

  // ---- SEO, once per page
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(new URL(path, origin).href, { waitUntil: "load", timeout: 60000 });
  const s = await page.evaluate(() => {
    const meta = (n, attr = "name") => document.querySelector(`meta[${attr}="${n}"]`)?.getAttribute("content") ?? null;
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((e) => {
      try {
        return JSON.parse(e.textContent ?? "");
      } catch {
        return null;
      }
    });
    // Hidden from screen readers on purpose (the room's photo tap areas; each item has a labelled tap point): not counted.
    const noName = [...document.querySelectorAll("a[href], button")].filter((e) => !e.closest("[aria-hidden=true]") && !(e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.getAttribute("title") || (e.textContent ?? "").trim() || e.querySelector("img[alt]:not([alt=''])"))).length;
    return {
      title: document.title,
      description: meta("description"),
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
      ogTitle: meta("og:title", "property"),
      ogDescription: meta("og:description", "property"),
      ogImage: meta("og:image", "property"),
      ogUrl: meta("og:url", "property"),
      twitter: meta("twitter:card"),
      robots: meta("robots"),
      viewport: meta("viewport"),
      lang: document.documentElement.lang,
      h1: document.querySelectorAll("h1").length,
      ldBad: ld.filter((x) => x === null).length,
      ldCount: ld.length,
      noAlt: [...document.images].filter((i) => !i.hasAttribute("alt")).length,
      noName,
    };
  });
  const bad = (cond, what) => cond && note(path, "-", "seo", what);
  bad(!s.title || s.title.length < 10 || s.title.length > 70, `title length ${s.title?.length}: "${s.title}"`);
  bad(!s.description || s.description.length < 50 || s.description.length > 175, `description length ${s.description?.length}`);
  bad(!s.canonical, "no canonical");
  bad(s.canonical && !/^https:\/\/www\.deltafurnishings\.com(\/|$)/.test(s.canonical), `canonical ${s.canonical}`);
  bad(!s.ogTitle || !s.ogDescription || !s.ogImage || !s.ogUrl, "Open Graph incomplete");
  bad(!s.twitter, "no twitter:card");
  bad(/noindex/i.test(s.robots ?? "") && !path.startsWith("/admin"), `robots ${s.robots}`);
  bad(!s.viewport, "no viewport meta");
  bad(!s.lang, "no html lang");
  bad(s.h1 !== 1, `${s.h1} h1`);
  bad(s.ldBad > 0, "JSON-LD that does not parse");
  bad(s.noAlt > 0, `${s.noAlt} images without alt`);
  bad(s.noName > 0, `${s.noName} links or buttons without a name`);
  await ctx.close();
  process.stdout.write(`${path} done\n`);
}
await browser.close();

const grouped = new Map();
for (const i of issues) {
  const k = `${i.kind} | ${i.page} | ${i.detail}`;
  grouped.set(k, [...(grouped.get(k) ?? []), i.width]);
}
console.log(`\n${grouped.size} distinct issues`);
for (const [k, widths] of grouped) console.log(`${k}  [widths ${widths.join(",")}]`);
process.exit(issues.length ? 1 : 0);
