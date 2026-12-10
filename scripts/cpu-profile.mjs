// Estimates the Worker's CPU time per request for each route, locally.
//
// It uses the same CPU profiler as DevTools ("press D" in wrangler dev):
// connect to the local Worker's inspector, record a CPU profile while
// sending requests, then add up the time the CPU was actually busy running
// Worker code (idle time and time spent waiting on D1/R2/network are not
// counted, the same rule Cloudflare uses for the 10 ms limit).
//
// Start the Worker first, with an inspector port:
//   npx opennextjs-cloudflare build
//   npx opennextjs-cloudflare populateCache local
//   npx wrangler dev --port 8787 --local --inspector-port 9230
// (or node worker/dev/start.mjs, which does the same). Then:
//   node scripts/cpu-profile.mjs [route ...]
//
// Options:
//   a route written rsc:/about is requested as page data for client
//     navigation (header RSC: 1), not as the HTML page
//   FRAMES=1  also print the 14 functions with the most own CPU time per
//     route (per request, from the warm runs)
//   DELTA=1   first sign in to the local dashboard (as worker/dev/cpu-admin.mjs
//     does) and hide the "Curtains & Blinds" collection card photo, then refresh
//     the live photo list, so it is not empty and every page goes through the
//     photo rewriter (lib/server/live-images.ts). The photo is put back at the end.
//   The "first request" figure is the route's first request since this run
//     started; on a freshly started Worker that is a cold security-header cache
//     (lib/server/headers.ts) as after a new isolate on Cloudflare.
//
// The numbers are an upper bound, not Cloudflare's figure: they come from
// this computer's CPU, include Wrangler's local-dev wrapper code that runs
// in the same Worker, and include the profiler's own overhead. Compare each
// route with /api/health, which does almost nothing, to see the extra work a
// route adds. The exact figure per request is shown in Workers Logs (CPU
// time) once the site runs on Cloudflare.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:8787";
const INSPECTOR = process.env.INSPECTOR ?? "http://127.0.0.1:9230";
const RUNS = Number(process.env.RUNS ?? 30);
const routes = process.argv.slice(2);
if (routes.length === 0) routes.push("/");

// ----- DELTA=1: a signed-in local dashboard session (same steps as worker/dev/cpu-admin.mjs)
const EMAIL = "owner@example.com";
const PASSWORDS = ["another long passphrase 2", "correct horse battery 1"];
let cookie = "";
let csrf = "";
let ipCounter = 0;
async function raw(method, path, body) {
  const headers = { "CF-Connecting-IP": `10.97.${(ipCounter >> 8) & 255}.${ipCounter++ & 255}` };
  if (cookie) headers.Cookie = cookie;
  if (method !== "GET") {
    headers.Origin = BASE;
    headers["Sec-Fetch-Site"] = "same-origin";
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set[0].split(";")[0];
  const text = await res.text();
  return { res, data: text && /json/.test(res.headers.get("Content-Type") ?? "") ? JSON.parse(text) : null };
}
async function call(method, path, body) {
  const { res, data } = await raw(method, path, body);
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}
async function signIn() {
  const vars = Object.fromEntries(
    readFileSync(".dev.vars", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
  // Start from a clean local owner (local database only).
  execFileSync("npx", ["wrangler", "d1", "execute", "AUTH_DB", "--local", "--command", "\"DELETE FROM sessions; DELETE FROM login_attempts; DELETE FROM admin_users;\""], { stdio: ["ignore", "ignore", "inherit"], shell: true });
  const status = await (await fetch(`${BASE}/api/admin/auth/status`)).json();
  if (status.setupRequired) {
    await raw("POST", "/api/admin/auth/setup", { setupCode: vars.SETUP_CODE, email: EMAIL, password: PASSWORDS[0] });
  } else {
    for (const password of PASSWORDS) {
      const { res } = await raw("POST", "/api/admin/auth/login", { email: EMAIL, password });
      if (res.ok && cookie) break;
    }
  }
  csrf = (await raw("GET", "/api/admin/me")).data?.csrf ?? "";
  if (!csrf) throw new Error("could not sign in to the local dashboard (run worker/dev/api-check.mjs once to create the local owner)");
}
let deltaCategory = null;
if (process.env.DELTA) {
  await signIn();
  const catalogue = await call("GET", "/api/admin/catalogue");
  deltaCategory = catalogue.categories.find((c) => c.slug === "curtains-blinds");
  if (!deltaCategory) throw new Error("no curtains-blinds collection (run npm run db:seed:demo)");
  await call("PATCH", `/api/admin/categories/${deltaCategory.id}`, { imageKey: "none" });
  await call("POST", "/api/admin/live/refresh");
}

const targets = await (await fetch(`${INSPECTOR}/json`)).json();
// Wrangler's inspector only accepts connections from its DevTools origin.
const ws = new WebSocket(targets[0].webSocketDebuggerUrl, {
  headers: { Origin: "https://devtools.devprod.cloudflare.dev" },
});
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let nextId = 1;
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
};
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}

// Busy CPU time in a profile: every sample except idle ones, weighted by the
// time since the previous sample.
const IDLE = new Set(["(idle)", "(program)"]);
function busyMs(profile) {
  const idleIds = new Set(
    profile.nodes.filter((n) => IDLE.has(n.callFrame.functionName)).map((n) => n.id),
  );
  let busyUs = 0;
  profile.samples.forEach((nodeId, i) => {
    if (!idleIds.has(nodeId)) busyUs += profile.timeDeltas[i] ?? 0;
  });
  return busyUs / 1000;
}
// Own ("self") time per function, as in worker/dev/cpu-admin.mjs.
function frames(p, top = 14) {
  const self = new Map();
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  p.samples.forEach((id, i) => {
    const cf = byId.get(id).callFrame;
    if (IDLE.has(cf.functionName)) return;
    const key = `${cf.url.split(/[\\/]/).slice(-2).join("/") || "(native)"} ${cf.functionName || "(anonymous)"}`;
    self.set(key, (self.get(key) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000);
  });
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, top);
}

// rsc:/path asks for the page data a client navigation fetches.
const request = (route) => {
  const rsc = route.startsWith("rsc:");
  return { url: new URL(rsc ? route.slice(4) : route, BASE).toString(), init: rsc ? { headers: { RSC: "1" } } : {} };
};

async function measure(route, runs) {
  const { url, init } = request(route);
  await send("Profiler.start");
  for (let i = 0; i < runs; i++) {
    const res = await fetch(url, init);
    await res.arrayBuffer();
  }
  const { result } = await send("Profiler.stop");
  return { total: busyMs(result.profile), profile: result.profile, status: (await fetch(url, init)).status };
}

await send("Profiler.enable");
// Sampling every 200 microseconds; finer sampling has crashed workerd on
// Windows.
await send("Profiler.setSamplingInterval", { interval: 200 });

// Baseline: /api/health does almost no work, so its figure is the local
// overhead (dev wrapper + profiler) that every request carries here.
const baselineUrl = new URL("/api/health", BASE).toString();
await measure(baselineUrl, 3);
const baseline = (await measure(baselineUrl, RUNS)).total / RUNS;

console.log(`CPU time per request, local estimate (${RUNS} requests per route)${deltaCategory ? " — live photo list not empty (DELTA)" : ""}`);
console.log(`  baseline /api/health: ${baseline.toFixed(2)} ms (local overhead on every request)`);
for (const route of routes) {
  // First request on its own: includes any one-time module loading.
  const first = await measure(route, 1);
  const warm = await measure(route, RUNS);
  const perReq = warm.total / RUNS;
  const extra = Math.max(0, perReq - baseline);
  const firstExtra = Math.max(0, first.total - baseline);
  console.log(
    `  ${route.padEnd(24)} status ${warm.status}  ` +
      `measured ${perReq.toFixed(2)} ms each, route's own work ~ ${extra.toFixed(2)} ms  ` +
      `| first request ~ ${firstExtra.toFixed(2)} ms${firstExtra > 10 ? "  (OVER 10 ms)" : ""}`,
  );
  if (process.env.FRAMES) console.log(frames(warm.profile).map(([k, v]) => `      ${(v / RUNS).toFixed(2)} ms  ${k}`).join("\n"));
}

ws.close();
if (deltaCategory) {
  // Put the collection card photo back and empty the live photo list again.
  await call("PATCH", `/api/admin/categories/${deltaCategory.id}`, { imageKey: null });
  await call("POST", "/api/admin/live/refresh");
}
process.exit(0);
