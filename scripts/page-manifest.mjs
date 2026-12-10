// Writes .open-next/page-manifest.json after the OpenNext build: for every pre-rendered page, the
// CSP hashes of its inline scripts (and styles, for the dashboard), the photo places it shows, and
// the Link header that lets the browser (and Cloudflare Early Hints) start the stylesheet, font and
// header photo before the HTML has arrived.
//
// Each entry is keyed by the ETag OpenNext sends for that page: `"` + md5 hex of the cached HTML + `"`
// (node_modules/@opennextjs/aws/dist/core/routing/cacheInterceptor.js, computeCacheControl). The Worker
// (worker/index.ts, lib/server/headers.ts) looks the response's ETag up, so a page view never reads or
// hashes the HTML. A page whose ETag is not here (another build, a page made at request time) falls back
// to hashing at runtime, so a stale manifest can never send wrong hashes.
//
// The hash rules must stay exactly those of inlineHashes() in lib/server/headers.ts.
//   node scripts/page-manifest.mjs     (run by npm run build / preview / deploy / upload)
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = ".open-next";
const OUT = path.join(ROOT, "page-manifest.json");

const idFile = path.join(ROOT, "assets", "BUILD_ID");
if (!existsSync(idFile)) {
  console.error(`page-manifest: ${idFile} is missing (run the OpenNext build first)`);
  process.exit(1);
}
const buildId = readFileSync(idFile, "utf8").trim();
// The build writes the cached pages to .open-next/cache/<BUILD_ID>/; `opennextjs-cloudflare populateCache`
// copies the same files to .open-next/assets/cdn-cgi/_next_cache/<BUILD_ID>/, which is what is served.
const cacheDir = [path.join(ROOT, "cache", buildId), path.join(ROOT, "assets", "cdn-cgi", "_next_cache", buildId)]
  .map((dir) => path.join(dir, "route-cache", "APP_PAGE"))
  .find((dir) => buildId && existsSync(dir));
if (!cacheDir) {
  console.error(`page-manifest: no pre-rendered pages for build ${buildId || "(empty BUILD_ID)"} in ${ROOT}/cache or ${ROOT}/assets/cdn-cgi/_next_cache`);
  process.exit(1);
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith(".cache")) yield full;
  }
}

/** Same as inlineHashes() in lib/server/headers.ts: the untrimmed body is hashed, empty ones skipped. */
function inlineHashes(html, tag) {
  const found = new Set();
  const re = new RegExp(`<${tag}(?![^>]*\\bsrc=)([^>]*)>([\\s\\S]*?)</${tag}>`, "gi");
  for (const m of html.matchAll(re)) {
    if (tag === "script" && /type=["']application\/(ld\+)?json["']/i.test(m[1])) continue;
    if (m[2].trim() === "") continue;
    found.add(`'sha256-${createHash("sha256").update(m[2], "utf8").digest("base64")}'`);
  }
  return [...found];
}

/** The photo places on the page (components/LivePhoto.tsx), so the Worker can tell whether a change concerns it. */
function places(html) {
  const out = new Set();
  for (const m of html.matchAll(/\sdata-live(?:-bg|-empty)?="([^"]*)"/g)) out.add(decode(m[1]));
  return [...out].sort();
}

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** Attributes of one tag, names lower-cased (React writes imageSrcSet, fetchPriority). */
function attributes(tag) {
  const out = {};
  for (const m of tag.slice(tag.indexOf(" ")).matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

/** Link header for a public page: its stylesheets, preloaded fonts and the high-priority (header) photo. */
function linkHeader(html) {
  const end = html.indexOf("</head>");
  const head = end === -1 ? html : html.slice(0, end);
  const styles = [];
  const fonts = [];
  const images = [];
  for (const m of head.matchAll(/<link\s[^>]*>/gi)) {
    const a = attributes(m[0]);
    const rel = (a.rel ?? "").toLowerCase();
    if (rel === "stylesheet" && a.href) styles.push(`<${a.href}>; rel=preload; as=style`);
    else if (rel === "preload" && a.as === "font" && a.href) fonts.push(`<${a.href}>; rel=preload; as=font; type="font/woff2"; crossorigin`);
    else if (rel === "preload" && a.as === "image" && (a.fetchpriority ?? "").toLowerCase() === "high") {
      const href = a.href || (a.imagesrcset ?? "").trim().split(/\s+/)[0];
      if (!href) continue;
      let v = `<${href}>; rel=preload; as=image`;
      if (a.imagesrcset) v += `; imagesrcset="${a.imagesrcset}"`;
      if (a.imagesizes) v += `; imagesizes="${a.imagesizes}"`;
      images.push(`${v}; fetchpriority=high`);
    }
  }
  const all = [...styles, ...fonts, ...images];
  return all.length ? all.join(", ") : null;
}

const manifest = {};
for (const file of walk(cacheDir)) {
  let entry;
  try {
    entry = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    continue;
  }
  if (typeof entry?.html !== "string") continue;
  const html = entry.html;
  // The route is the part after the "$" folder: .../APP_PAGE/<hash>/$/admin/login.cache -> /admin/login.
  const parts = path.relative(cacheDir, file).split(path.sep);
  const route = "/" + parts.slice(parts.indexOf("$") + 1).join("/").replace(/\.cache$/, "");
  const admin = route === "/admin" || route.startsWith("/admin/");
  const etag = `"${createHash("md5").update(html).digest("hex")}"`;
  manifest[etag] = {
    s: inlineHashes(html, "script"),
    // Style hashes only matter for the dashboard policy; public pages allow inline styles.
    t: admin ? inlineHashes(html, "style") : [],
    p: places(html),
    l: admin ? null : linkHeader(html),
    admin,
  };
}

const count = Object.keys(manifest).length;
if (count === 0) {
  console.error("page-manifest: no page with HTML found");
  process.exit(1);
}
writeFileSync(OUT, JSON.stringify(manifest));
console.log(`page-manifest: ${count} pages -> ${OUT}`);
