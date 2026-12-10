// Checks the headers the local Worker sends with pages and static files:
//   - the CSP of each page lists exactly the SHA-256 of its inline scripts (and styles on the dashboard),
//     worked out here from the body received, and is otherwise the same policy text as before;
//   - the page is in the build's page manifest (.open-next/page-manifest.json), so the Worker took its
//     hashes from there and did not read the page;
//   - public pages carry a Link header (stylesheet, font, header photo) whose every URL loads;
//   - a revalidation (If-None-Match) is a 304 without CSP, or a 200 with the page's full policy;
//   Run it with the local live photo list empty (public pages keep their ETag only then).
//   - default photos, logos and the favicon have the one-day cache; uploaded photos (/m/) and build files
//     (/_next/static/) stay immutable.
//   node scripts/headers-check.mjs [base]     (local Worker only, default http://localhost:8787)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { findDesignPage } from "./find-design-page.mjs";

const BASE = process.argv[2] ?? "http://localhost:8787";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) {
  console.error("headers-check runs against the local Worker only");
  process.exit(2);
}
if (BASE.startsWith("https:")) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"; // local self-signed certificate

const manifest = JSON.parse(readFileSync(".open-next/page-manifest.json", "utf8"));
const DAY = "public, max-age=86400, stale-while-revalidate=604800";

const results = [];
function ok(name, pass, detail = "") {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
const get = (path, init) => fetch(new URL(path, BASE), { redirect: "manual", signal: AbortSignal.timeout(30_000), ...init });

// The policy text of lib/server/headers.ts (siteCsp / adminCsp), so any change to it shows here.
const siteCsp = (scripts) =>
  `default-src 'self'; script-src 'self' https://challenges.cloudflare.com ${scripts.join(" ")}`.trim() +
  "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src https://challenges.cloudflare.com https://www.google.com; media-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests";
const adminCsp = (scripts, styles) =>
  [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${scripts.join(" ")}`.trim(),
    `style-src 'self' ${styles.join(" ")}`.trim(),
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

// Same rules as inlineHashes() in lib/server/headers.ts.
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

/** Splits a Link header into its values (commas inside <...> or "..." do not split). */
function linkValues(header) {
  const out = [];
  let cur = "";
  let quoted = false;
  let angled = false;
  for (const ch of header) {
    if (ch === '"' && !angled) quoted = !quoted;
    else if (ch === "<" && !quoted) angled = true;
    else if (ch === ">" && !quoted) angled = false;
    if (ch === "," && !quoted && !angled) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map((v) => {
    const url = v.match(/^<([^>]*)>/)?.[1] ?? "";
    const params = Object.fromEntries([...v.matchAll(/;\s*([a-z]+)(?:=("([^"]*)"|[^;]*))?/gi)].map((m) => [m[1].toLowerCase(), m[3] ?? m[2] ?? ""]));
    return { url, params };
  });
}
const TYPES = { style: /^text\/css/, font: /^font\/woff2/, image: /^image\// };

const pages = ["/", "/collection", "/collection/curtains-blinds", await findDesignPage(BASE), "/about", "/contact", "/admin/login"];
let mPhoto = null;
let nextStatic = null;
for (const path of pages) {
  const admin = path.startsWith("/admin");
  const res = await get(path);
  const body = await res.text();
  ok(`${path} 200 HTML`, res.status === 200 && (res.headers.get("Content-Type") ?? "").includes("text/html"), String(res.status));
  const etag = res.headers.get("ETag");
  // No ETag on a public page means the live photo list is not empty (the rewritten page drops it).
  ok(`${path} is in the page manifest`, Boolean(etag && manifest[etag]), etag ?? "no ETag: is the local live photo list empty?");
  const scripts = inlineHashes(body, "script");
  const styles = admin ? inlineHashes(body, "style") : [];
  const csp = res.headers.get("Content-Security-Policy") ?? "";
  const listed = new Set((csp.match(/'sha256-[^']+'/g) ?? []));
  const missing = [...scripts, ...styles].filter((h) => !listed.has(h));
  ok(`${path} CSP lists every inline ${admin ? "script and style" : "script"} (${scripts.length}${admin ? ` + ${styles.length}` : ""})`, missing.length === 0, missing.length ? `${missing.length} missing` : "");
  ok(`${path} CSP text as before`, csp === (admin ? adminCsp(scripts, styles) : siteCsp(scripts)), csp === "" ? "no CSP" : "");
  if (admin) {
    ok(`${path} dashboard headers`, res.headers.get("X-Frame-Options") === "DENY" && res.headers.get("Referrer-Policy") === "no-referrer" && /noindex/.test(res.headers.get("X-Robots-Tag") ?? ""));
    ok(`${path} no Link header`, !res.headers.has("Link"));
  } else {
    const link = res.headers.get("Link");
    ok(`${path} Link header`, Boolean(link), link ? `${linkValues(link).length} values` : "missing");
    for (const { url, params } of link ? linkValues(link) : []) {
      const urls = [url, ...(params.imagesrcset ? params.imagesrcset.split(",").map((c) => c.trim().split(/\s+/)[0]) : [])];
      for (const u of new Set(urls)) {
        const r = await get(u);
        await r.arrayBuffer();
        const type = r.headers.get("Content-Type") ?? "";
        ok(`${path} Link ${params.as} ${u} loads`, r.status === 200 && (TYPES[params.as]?.test(type) ?? false), `${r.status} ${type}`);
        if (u.startsWith("/_next/static/")) nextStatic ??= u;
      }
    }
  }
  if (etag) {
    // A 304 must carry no CSP (lib/server/headers.ts). OpenNext's cache interception does not answer
    // If-None-Match itself (locally and on the live site the page comes back as a 200), so a 200 passes
    // when it carries the page's own full policy, never a policy without the hashes.
    const again = await get(path, { headers: { "If-None-Match": etag } });
    await again.arrayBuffer();
    const againCsp = again.headers.get("Content-Security-Policy");
    ok(
      `${path} revalidation: 304 without CSP, or 200 with the page's policy`,
      again.status === 304 ? againCsp === null : again.status === 200 && againCsp === csp,
      String(again.status),
    );
  }
  mPhoto ??= body.match(/\/m\/[0-9a-f]{16}-\d+\.webp/)?.[0] ?? null;
}

const demo = (await (await get("/")).text()).match(/\/demo\/[a-z0-9-]+\.webp/)?.[0] ?? "/demo/about-hero-640.webp";
for (const path of [demo, "/brand/logo-color.webp", "/favicon.ico"]) {
  const r = await get(path);
  await r.arrayBuffer();
  ok(`${path} one-day cache`, r.status === 200 && r.headers.get("Cache-Control") === DAY, `${r.status} ${r.headers.get("Cache-Control")}`);
}
for (const [what, path] of [["/m/ photo", mPhoto], ["/_next/static/ file", nextStatic]]) {
  if (!path) {
    console.log(`SKIP  no ${what} on the checked pages`);
    continue;
  }
  const r = await get(path);
  await r.arrayBuffer();
  ok(`${path} immutable`, r.status === 200 && /immutable/.test(r.headers.get("Cache-Control") ?? ""), `${r.status} ${r.headers.get("Cache-Control")}`);
}

const failed = results.filter((p) => !p).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
