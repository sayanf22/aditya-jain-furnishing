// Security headers for responses the Worker produces (pages from Next.js,
// photos from R2). Static files straight from Workers Static Assets get the
// same headers from public/_headers, because `_headers` does not apply to
// responses made by Worker code. Keep both in step.
// Pages are pre-rendered, so a per-request nonce is not possible (Next.js CSP guide: nonces need dynamic
// rendering); the policy lists the SHA-256 of each inline block instead. The hashes come from the build
// manifest (scripts/page-manifest.mjs, looked up by the page's ETag in worker/index.ts), so a page view
// does not read the HTML; a page missing from it is hashed here at runtime, with the same rules.
// Dashboard policy: no script or style may run unless it is a file from this site or an inline block
// whose SHA-256 is listed.
const adminCsp = (scripts: string[] = [], styles: string[] = []) =>
  [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the photo encoder (WebAssembly libwebp, used where the browser cannot make WebP, e.g. Safari) compile; it does not allow eval() of JavaScript.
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

const POLICIES = new Map<string, string>();

async function inlineHashes(html: string, tag: "script" | "style"): Promise<string[]> {
  const found = new Set<string>();
  const re = new RegExp(`<${tag}(?![^>]*\\bsrc=)([^>]*)>([\\s\\S]*?)</${tag}>`, "gi");
  for (const m of html.matchAll(re)) {
    if (tag === "script" && /type=["']application\/(ld\+)?json["']/i.test(m[1])) continue;
    if (m[2].trim() === "") continue;
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(m[2])));
    found.add(`'sha256-${btoa(String.fromCharCode(...digest))}'`);
  }
  return [...found];
}
// Public pages: scripts only from this site, Cloudflare Turnstile (the enquiry form check) and the inline
// blocks of that page, by hash (same approach as the dashboard). Styles stay 'unsafe-inline': Next.js and
// React write style attributes, and CSS cannot run script.
const siteCsp = (scripts: string[] = []) =>
  `default-src 'self'; script-src 'self' https://challenges.cloudflare.com ${scripts.join(" ")}`.trim() +
  "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src https://challenges.cloudflare.com https://www.google.com; media-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests";
const SITE_CSP = siteCsp();

const GLOBAL: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Strict-Transport-Security": "max-age=31536000",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": SITE_CSP,
};

const ADMIN: Record<string, string> = {
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": adminCsp(),
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};

export const isAdminPath = (pathname: string): boolean => pathname === "/admin" || pathname.startsWith("/admin/");

/**
 * What the build worked out for one pre-rendered page (scripts/page-manifest.mjs): script hashes (s), style
 * hashes (t, dashboard only), the photo places on it (p), the Link header for a public page (l).
 */
export type PageInfo = { s: string[]; t: string[]; p: string[]; l: string | null; admin: boolean };

/**
 * Returns a copy of `response` with the site's security headers added (existing ones are kept, admin ones win).
 * `info` is the page's build manifest entry, when there is one.
 */
export async function withSecurityHeaders(response: Response, pathname: string, info?: PageInfo): Promise<Response> {
  if (response.status === 101) return response;
  const admin = isAdminPath(pathname);
  let out: Response;
  let policy: string | null = null;
  const isHtml = (response.headers.get("Content-Type") ?? "").includes("text/html");
  if (isHtml) {
    // Pre-rendered pages don't change while a Worker version runs: remember the policy per page and version
    // (the ETag is a hash of the page), and stream the body untouched on later requests instead of reading it.
    const etag = response.headers.get("ETag");
    const key = etag ? `${pathname} ${etag}` : null;
    policy = key ? (POLICIES.get(key) ?? null) : null;
    if (!policy && info && response.status !== 304) {
      // From the build manifest: the body is never read. (A 304 keeps the rule below exactly as before.)
      policy = info.admin ? adminCsp(info.s, info.t) : siteCsp(info.s);
      if (POLICIES.size > 256) POLICIES.clear();
      if (key) POLICIES.set(key, policy);
    }
    if (policy) {
      out = new Response(response.body, response);
    } else {
      const html = await response.text();
      const scripts = await inlineHashes(html, "script");
      policy = admin ? adminCsp(scripts, await inlineHashes(html, "style")) : siteCsp(scripts);
      if (POLICIES.size > 256) POLICIES.clear();
      if (key) POLICIES.set(key, policy);
      out = new Response(html, response);
    }
  } else {
    out = new Response(response.body, response);
  }
  // A 304 updates the headers of the copy the browser keeps (RFC 9111, 4.3.4). That copy already has the policy
  // made for its own HTML, so a 304 carries no policy: a general one without the page's hashes would replace it
  // and block the page's inline scripts (seen in Firefox).
  const notModified = response.status === 304;
  for (const [name, value] of Object.entries(GLOBAL)) if (!out.headers.has(name)) out.headers.set(name, value);
  if (admin) for (const [name, value] of Object.entries(ADMIN)) out.headers.set(name, value);
  if (policy) out.headers.set("Content-Security-Policy", policy);
  else if (notModified) out.headers.delete("Content-Security-Policy");
  // Public pages: preload the stylesheet, font and header photo (from the build manifest). The browser starts
  // them with the headers, and Cloudflare can send them ahead as 103 Early Hints when that zone setting is on
  // (https://developers.cloudflare.com/cache/advanced-configuration/early-hints/).
  if (info?.l && !info.admin && response.status === 200 && isHtml && !out.headers.has("Link")) out.headers.set("Link", info.l);
  return out;
}