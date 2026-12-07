// Checks the scheduled publish (lib/server/publish.ts autoPublishIfDue) against a real SQLite copy of
// content_state: a first request, no repeat while a build may still be running, up to 2 retries when the
// build did not reach the site, then it gives up; a new change starts again. No network: the deploy hook
// is a local stub that counts calls.
//   node scripts/publish-retry-check.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const dir = mkdtempSync(join(tmpdir(), "publish-check-"));
const out = join(dir, "publish.mjs");
execFileSync("npx", ["esbuild", "lib/server/publish.ts", "--bundle", "--platform=node", "--format=esm", `--outfile=${out}`, "--log-level=error"], { stdio: "inherit", shell: true });
const { autoPublishIfDue } = await import(pathToFileURL(out).href);

// D1-shaped wrapper over node:sqlite (prepare/bind/first/run).
const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE content_state (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, updated_at TEXT NOT NULL,
  requested_version INTEGER, requested_at TEXT, live_version INTEGER NOT NULL DEFAULT 0, publish_attempts INTEGER NOT NULL DEFAULT 0)`);
const DB = {
  prepare(sql) {
    let args = [];
    const stmt = {
      bind: (...a) => ((args = a.map((v) => (v === undefined ? null : v))), stmt),
      first: async () => sqlite.prepare(sql.replace(/\?(\d+)/g, "?")).get(...order(sql, args)) ?? null,
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql.replace(/\?(\d+)/g, "?")).run(...order(sql, args)).changes) } }),
    };
    return stmt;
  },
};
// D1 uses numbered ?1 ?2; node:sqlite positional ?: map each occurrence to its value.
const order = (sql, args) => [...sql.matchAll(/\?(\d+)/g)].map((m) => args[Number(m[1]) - 1]);

let hookCalls = 0;
const server = createServer((req, res) => ((hookCalls += 1), res.end("ok"))).listen(0);
await new Promise((r) => server.once("listening", r));
const env = { DB, DEPLOY_HOOK_URL: `http://127.0.0.1:${server.address().port}/hook` };

const results = [];
const ok = (name, pass, detail = "") => results.push(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const sqlTime = (msAgo) => new Date(Date.now() - msAgo).toISOString().replace("T", " ").slice(0, 19);
const state = () => sqlite.prepare("SELECT * FROM content_state WHERE id = 1").get();
const MIN = 60_000;

// The running site was built from version 0 (lib/build-info.json in a local checkout).
sqlite.exec(`INSERT INTO content_state (id, version, updated_at) VALUES (1, 5, '${sqlTime(10 * MIN)}')`);

let r = await autoPublishIfDue(env);
ok("saved changes, editing stopped: asks for a build", r === "requested" && hookCalls === 1 && state().publish_attempts === 1, `${r} ${hookCalls}`);
r = await autoPublishIfDue(env);
ok("while that build may still be running: no second request", r === "already-requested" && hookCalls === 1, r);

for (const n of [2, 3]) {
  sqlite.exec(`UPDATE content_state SET requested_at = '${iso(16 * MIN)}'`);
  r = await autoPublishIfDue(env);
  ok(`build did not arrive after 15 minutes: retry ${n - 1}`, r === "requested" && hookCalls === n && state().publish_attempts === n, `${r} calls ${hookCalls} attempts ${state().publish_attempts}`);
}
sqlite.exec(`UPDATE content_state SET requested_at = '${iso(16 * MIN)}'`);
r = await autoPublishIfDue(env);
ok("after 3 attempts for the same changes it stops (no loop on a broken build)", r === "gave-up" && hookCalls === 3, `${r} ${hookCalls}`);

sqlite.exec(`UPDATE content_state SET version = 6, updated_at = '${sqlTime(10 * MIN)}'`);
r = await autoPublishIfDue(env);
ok("a new change starts the count again", r === "requested" && hookCalls === 4 && state().publish_attempts === 1 && state().requested_version === 6, `${r} ${hookCalls} ${JSON.stringify(state())}`);

sqlite.exec(`UPDATE content_state SET version = 7, updated_at = '${sqlTime(0)}'`);
r = await autoPublishIfDue(env);
ok("while the owner is still editing: waits", r === "still-editing" && hookCalls === 4, r);

server.close();
rmSync(dir, { recursive: true, force: true });
console.log(results.join("\n"));
process.exit(results.some((x) => x.startsWith("FAIL")) ? 1 : 0);
