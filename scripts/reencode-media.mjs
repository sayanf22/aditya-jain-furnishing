// Makes existing library photos smaller where nobody could see the difference, and adds the 640 px
// size phones use.
//   node scripts/reencode-media.mjs <base> [--apply] [--limit N] [--quality Q] [--log <file.json>]
// <base> http://localhost:8787 signs in to the local Worker like worker/dev/cpu-admin.mjs (it clears the
// local sign-in tables). Any other base needs ADMIN_COOKIE: the session cookie copied from a signed-in
// dashboard (for example "__Host-delta_admin=..."). It only uses the dashboard API over HTTP: it never
// calls wrangler for a remote database and never uses --remote.
//
// LIVE USE IS A MANUAL STEP AFTER THE OWNER APPROVES. Run the dry run first (the default: nothing is
// changed, a table of what would happen is printed), then --apply. Applying bumps the content version,
// so the auto-publish rebuild (3 minutes after edits stop) bakes the new keys into the pages and the
// live photo list empties again.
//
// Per photo: download the largest /m/<hash>-<W>.webp; make every old width (plus 640 when the old set
// is exactly 480, 800, 1200) from it with sharp (lanczos3, WebP effort 6). Quality: Q 85, then 82, then
// 80 (or only --quality Q); the lowest Q is kept whose new largest file scores SSIMULACRA 2 >= 80 against
// the old largest (https://github.com/cloudinary/ssimulacra2: 80 = not noticeable side by side at 1:1)
// and whose files at the old widths are at most 85% of the old bytes (the added 640 is extra and not
// counted). Otherwise the photo is left untouched ("kept").
// --apply, per photo: upload the new sizes (POST /api/admin/media, like the dashboard), swap every place
// to it (POST /api/admin/media/<old>/replace). After every 20 swaps and at the end: POST
// /api/admin/live/refresh, check every new file answers 200 from /m/, then DELETE the old photos (a 409
// "in use" is reported, never forced). At most 3 requests per second. Each result is appended to the
// log; a rerun with the same log skips photos already done and the copies it made.
// Needs SSIMULACRA 2 outside package.json: npm install --prefix .stock/tools @nrs-binding/ssimulacra2@1.0.23
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const BASE = (args[0] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(BASE)) {
  console.log("usage: node scripts/reencode-media.mjs <base> [--apply] [--limit N] [--quality Q] [--log file.json]");
  process.exit(2);
}
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE);
if (!LOCAL && !BASE.startsWith("https://")) {
  console.log("A base other than localhost must be https.");
  process.exit(2);
}
const APPLY = args.includes("--apply");
const LIMIT = Number(opt("limit", "0")) || Infinity;
const QUALITIES = opt("quality") ? [Number(opt("quality"))] : [85, 82, 80];
if (QUALITIES.some((q) => !Number.isInteger(q) || q < 50 || q > 95)) {
  console.log("--quality must be a whole number from 50 to 95.");
  process.exit(2);
}
const LOG = opt("log");
const MIN_SCORE = 80;
const MAX_RATIO = 0.85;
const BATCH = 20;
const TMP = ".stock/reencode";
mkdirSync(TMP, { recursive: true });

let getScore;
try {
  // The native binding (index.js), not the package's main.js, which loads a second sharp and crashes.
  ({ getScore } = createRequire(path.resolve(".stock/tools/package.json"))("@nrs-binding/ssimulacra2/index.js"));
} catch {
  console.log("SSIMULACRA 2 is not installed. Run:\n  npm install --prefix .stock/tools @nrs-binding/ssimulacra2@1.0.23");
  process.exit(2);
}

// ----- requests: at most 3 per second (the dashboard API allows 240 a minute), 60 s timeout
let last = 0;
async function throttle() {
  const waitMs = last + 340 - Date.now();
  if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
  last = Date.now();
}
let cookie = process.env.ADMIN_COOKIE ? (process.env.ADMIN_COOKIE.includes("=") ? process.env.ADMIN_COOKIE : `__Host-delta_admin=${process.env.ADMIN_COOKIE}`) : "";
let csrf = "";
async function request(method, url, body, { tries = 1 } = {}) {
  for (let attempt = 1; ; attempt++) {
    await throttle();
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (LOCAL) headers["CF-Connecting-IP"] = "10.97.0.1";
    if (method !== "GET") {
      headers.Origin = BASE;
      headers["Sec-Fetch-Site"] = "same-origin";
      if (csrf) headers["X-CSRF-Token"] = csrf;
    }
    let payload = body;
    if (body !== undefined && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    try {
      const res = await fetch(url.startsWith("http") ? url : `${BASE}${url}`, { method, headers, body: payload, signal: AbortSignal.timeout(60_000) });
      const set = res.headers.getSetCookie?.() ?? [];
      if (set.length && LOCAL) cookie = set[0].split(";")[0];
      const buf = Buffer.from(await res.arrayBuffer());
      let data = null;
      if ((res.headers.get("content-type") ?? "").includes("json")) {
        try {
          data = JSON.parse(buf.toString("utf8"));
        } catch {
          data = null;
        }
      }
      if (res.status >= 500 && attempt < tries) continue;
      return { status: res.status, data, buf, text: buf.toString("utf8").slice(0, 300) };
    } catch (e) {
      // A dropped connection or a timeout: try again (every write here is safe to repeat: an upload of
      // the same files returns the same photo, a second swap finds nothing left to change).
      if (attempt >= Math.max(tries, 3)) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
const api = (method, p, body, o) => request(method, `/api/admin${p}`, body, o);

// ----- sign in
async function signIn() {
  if (!cookie) {
    if (!LOCAL) {
      console.log("Set ADMIN_COOKIE to the session cookie of a signed-in dashboard for a base other than localhost.");
      process.exit(2);
    }
    // Local only: start from a clean local owner, exactly as worker/dev/cpu-admin.mjs does.
    const vars = Object.fromEntries(
      readFileSync(".dev.vars", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    );
    execFileSync("npx", ["wrangler", "d1", "execute", "AUTH_DB", "--local", "--command", "\"DELETE FROM sessions; DELETE FROM login_attempts; DELETE FROM admin_users;\""], { stdio: ["ignore", "ignore", "inherit"], shell: true });
    const status = (await request("GET", "/api/admin/auth/status")).data;
    if (status?.setupRequired) {
      await api("POST", "/auth/setup", { setupCode: vars.SETUP_CODE, email: "owner@example.com", password: "another long passphrase 2" });
    }
  }
  const me = await api("GET", "/me");
  csrf = me.data?.csrf ?? "";
  if (!csrf) {
    console.log(`Could not sign in (GET /api/admin/me answered ${me.status}).`);
    process.exit(1);
  }
}

// ----- log
const log = LOG && existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : [];
const done = new Set(log.filter((e) => e.done).map((e) => e.key));
const made = new Set(log.filter((e) => e.newKey).map((e) => e.newKey));
function record(entry) {
  log.push({ ...entry, at: new Date().toISOString(), apply: APPLY });
  if (LOG) {
    mkdirSync(path.dirname(path.resolve(LOG)), { recursive: true });
    writeFileSync(LOG, JSON.stringify(log, null, 2));
  }
}

// ----- one photo
const LIBRARY_KEY = /^m\/[0-9a-f]{16}$/;
const fileUrl = (key, width) => `/${key}-${width}.webp`;
async function plan(asset) {
  const largest = Math.max(...asset.widths);
  const old = await request("GET", fileUrl(asset.key, largest), undefined, { tries: 3 });
  if (old.status !== 200) return { action: "error", reason: `download ${largest}: ${old.status}` };
  const widths = [...asset.widths];
  if (widths.join() === "480,800,1200" && largest >= 640) widths.splice(1, 0, 640);
  const stem = asset.key.slice(2);
  const oldPng = path.resolve(TMP, `${stem}-old.png`);
  const newPng = path.resolve(TMP, `${stem}-new.png`);
  await sharp(old.buf).removeAlpha().png().toFile(oldPng);
  let best = null;
  let tried = null;
  for (const q of QUALITIES) {
    const files = [];
    for (const width of widths) {
      const buf = width === largest
        ? await sharp(old.buf).webp({ quality: q, effort: 6 }).toBuffer()
        : await sharp(old.buf).resize({ width, kernel: "lanczos3" }).webp({ quality: q, effort: 6 }).toBuffer();
      files.push({ width, buf });
    }
    await sharp(files.find((f) => f.width === largest).buf).removeAlpha().png().toFile(newPng);
    const score = Number(getScore(oldPng, newPng).toFixed(2));
    const sameWidths = files.filter((f) => asset.widths.includes(f.width)).reduce((s, f) => s + f.buf.length, 0);
    const total = files.reduce((s, f) => s + f.buf.length, 0);
    tried = { q, score, sameWidths, total, files };
    if (score < MIN_SCORE) break; // lower qualities only score lower
    if (sameWidths <= asset.bytes * MAX_RATIO) best = tried;
  }
  const meta = await sharp(old.buf).metadata();
  return best
    ? { action: "replace", ...best, width: meta.width, height: meta.height }
    : { action: "kept", reason: tried.score < MIN_SCORE ? "score" : "bytes", ...tried, width: meta.width, height: meta.height };
}

// ----- run
await signIn();
const assets = [];
for (let cursor = null; ; ) {
  const page = await api("GET", `/media?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, undefined, { tries: 3 });
  if (page.status !== 200) {
    console.log(`GET /api/admin/media answered ${page.status}: ${page.text}`);
    process.exit(1);
  }
  assets.push(...page.data.items);
  if (!page.data.nextCursor) break;
  cursor = page.data.nextCursor;
}
const todo = assets.filter((a) => LIBRARY_KEY.test(a.key) && !done.has(a.key) && !made.has(a.key)).slice(0, LIMIT);
console.log(`${assets.length} photos in the library, ${todo.length} to look at (${APPLY ? "APPLY" : "dry run"}; quality ${QUALITIES.join("/")}; keep when score >= ${MIN_SCORE} and old widths <= ${MAX_RATIO * 100}% of the old bytes)`);
console.log(`${"key".padEnd(20)} ${"old KB".padStart(8)} ${"new KB".padStart(8)} ${"+640".padStart(6)} ${"Q".padStart(3)} ${"score".padStart(6)}  action`);

const kb = (n) => (n / 1024).toFixed(1);
const totals = { old: 0, oldChanged: 0, newSame: 0, newTotal: 0, replaced: 0, kept: 0, errors: 0, inUse: 0 };
let pending = []; // swapped, waiting for refresh, file check and delete of the old photo
async function settle() {
  if (pending.length === 0) return;
  const refresh = await api("POST", "/live/refresh", undefined, { tries: 3 });
  if (refresh.status !== 200) console.log(`  live refresh answered ${refresh.status}: ${refresh.text}`);
  for (const p of pending) {
    let filesOk = true;
    for (const width of p.newWidths) {
      const r = await request("GET", fileUrl(p.newKey, width), undefined, { tries: 3 });
      if (r.status !== 200) filesOk = false;
    }
    if (!filesOk) {
      console.log(`  ${p.key}: a new file did not answer 200, the old photo is left in the library`);
      record({ key: p.key, newKey: p.newKey, action: "check-failed", done: false });
      totals.errors++;
      continue;
    }
    const del = await api("DELETE", `/media/${p.oldId}`);
    const action = del.status === 200 ? "replaced" : del.status === 409 ? "replaced, old still in use" : `replaced, delete ${del.status}`;
    if (del.status === 409) totals.inUse++;
    record({ ...p.entry, action, done: true, deleteStatus: del.status });
  }
  pending = [];
}

for (const asset of todo) {
  let result;
  try {
    result = await plan(asset);
  } catch (e) {
    result = { action: "error", reason: String(e?.message ?? e) };
  }
  totals.old += asset.bytes;
  const entry = { key: asset.key, id: asset.id, oldBytes: asset.bytes, oldWidths: asset.widths, q: result.q ?? null, score: result.score ?? null, newBytesSameWidths: result.sameWidths ?? null, newBytesTotal: result.total ?? null, newWidths: result.files?.map((f) => f.width) ?? null };
  const line = (action) =>
    console.log(`${asset.key.padEnd(20)} ${kb(asset.bytes).padStart(8)} ${(result.sameWidths ? kb(result.sameWidths) : "-").padStart(8)} ${(result.total && result.sameWidths ? kb(result.total - result.sameWidths) : "-").padStart(6)} ${String(result.q ?? "-").padStart(3)} ${(result.score ?? "-").toString().padStart(6)}  ${action}`);
  if (result.action === "error") {
    totals.errors++;
    line(`error: ${result.reason}`);
    record({ ...entry, action: "error", reason: result.reason, done: false });
    continue;
  }
  if (result.action === "kept") {
    totals.kept++;
    line(`kept (${result.reason === "score" ? `score under ${MIN_SCORE}` : "saves under 15%"})`);
    record({ ...entry, action: "kept", reason: result.reason, done: APPLY });
    continue;
  }
  totals.oldChanged += asset.bytes;
  totals.newSame += result.sameWidths;
  totals.newTotal += result.total;
  totals.replaced++;
  if (!APPLY) {
    line("would replace");
    record({ ...entry, action: "would replace", done: false });
    continue;
  }
  const form = new FormData();
  const meta = { width: result.width, height: result.height };
  if (asset.label) meta.label = asset.label;
  if (asset.alt) meta.alt = asset.alt;
  form.set("meta", JSON.stringify(meta));
  for (const f of result.files) form.set(`w${f.width}`, new Blob([f.buf], { type: "image/webp" }), `w${f.width}.webp`);
  const up = await api("POST", "/media", form);
  if (up.status !== 200 && up.status !== 201) {
    totals.errors++;
    line(`error: upload ${up.status} ${up.data?.error?.code ?? ""}`);
    record({ ...entry, action: "error", reason: `upload ${up.status} ${up.text}`, done: false });
    continue;
  }
  if (up.data.key === asset.key) {
    line("same file, skipped");
    record({ ...entry, action: "same", done: true });
    continue;
  }
  const swap = await api("POST", `/media/${asset.id}/replace`, { with: up.data.id });
  if (swap.status !== 200) {
    totals.errors++;
    line(`error: replace ${swap.status} ${swap.data?.error?.code ?? ""}`);
    record({ ...entry, newKey: up.data.key, action: "error", reason: `replace ${swap.status} ${swap.text}`, done: false });
    continue;
  }
  line(`replaced in ${swap.data.updated} places -> ${up.data.key}`);
  pending.push({ key: asset.key, oldId: asset.id, newKey: up.data.key, newWidths: up.data.widths, entry: { ...entry, newKey: up.data.key, newId: up.data.id, places: swap.data.updated } });
  if (pending.length >= BATCH) await settle();
}
await settle();

const saving = totals.oldChanged ? ((1 - totals.newSame / totals.oldChanged) * 100).toFixed(1) : "0";
console.log(
  `\n${totals.replaced} ${APPLY ? "replaced" : "would be replaced"}, ${totals.kept} kept, ${totals.errors} errors${totals.inUse ? `, ${totals.inUse} old photos still in use (not deleted)` : ""}.` +
    `\nBytes of the photos looked at: ${kb(totals.old)} KB. Of the ${totals.replaced} changed: ${kb(totals.oldChanged)} KB -> ${kb(totals.newSame)} KB at the same widths (-${saving}%), ${kb(totals.newTotal)} KB with the added 640 px files.`,
);
process.exit(totals.errors ? 1 : 0);
