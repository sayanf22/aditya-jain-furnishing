// Publish: compares the content version in the database with the version the
// running site was built from, and asks Workers Builds (deploy hook) to
// rebuild the site. Photos already show when they are saved
// (lib/server/live-images.ts); everything else changes when that build finishes.
//
// The site is pre-built pages (fast and free), so a change in the dashboard reaches visitors only
// after a rebuild. Two ways to start one: the Publish button (now), and autoPublishIfDue(), which a
// scheduled run (every 3 minutes, worker/index.ts) calls: once nothing has been edited for 2 minutes
// and the changes have not been requested yet, it asks for the rebuild by itself. If a build was asked
// for but the live site has not caught up 15 minutes later (the build failed), it asks again, at most
// MAX_ATTEMPTS times for the same changes, and the dashboard says the last publish did not finish.
import type { PublishStatus } from "../admin-api";
import buildInfo from "../build-info.json";
import { audit } from "./audit";
import type { Ctx } from "./context";
import type { AdminEnv } from "./env";
import { fail } from "./http";

const BUILDING_WINDOW_MS = 15 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;
/** How long nothing may be edited before the scheduled run publishes by itself. */
const QUIET_MS = 2 * 60 * 1000;
/** Most times one set of changes is asked for (the first request and two retries). */
const MAX_ATTEMPTS = 3;

type StateRow = { version: number; requested_version: number | null; requested_at: string | null; publish_attempts?: number };

function hookUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
    return u.protocol === "https:" || (u.protocol === "http:" && local) ? u : null;
  } catch {
    return null;
  }
}

function statusFrom(row: StateRow, configured: boolean, nowMs = Date.now()): PublishStatus {
  const liveVersion = Number(buildInfo.contentVersion) || 0;
  const waiting = Math.max(0, row.version - liveVersion);
  const requestedAt = row.requested_at;
  const recent = requestedAt !== null && nowMs - Date.parse(requestedAt) < BUILDING_WINDOW_MS;
  const state: PublishStatus["state"] = waiting === 0 ? "current" : recent && (row.requested_version ?? 0) >= row.version ? "building" : "changes";
  // Asked for more than 15 minutes ago and the live site still runs an older build: that build did not finish.
  // (Only where publishing is set up: a local copy without a deploy hook never builds.)
  const lastFailed = configured && waiting > 0 && !recent && requestedAt !== null && (row.requested_version ?? 0) > liveVersion;
  const retrying = lastFailed && (row.requested_version ?? 0) >= row.version && (row.publish_attempts ?? 0) < MAX_ATTEMPTS;
  return { state, version: row.version, liveVersion, changesWaiting: waiting, requestedAt, configured, lastFailed, retrying };
}

async function readState(c: Ctx): Promise<StateRow> {
  const row = await c.env.DB.prepare("SELECT version, requested_version, requested_at, publish_attempts FROM content_state WHERE id = 1").first<StateRow>();
  if (!row) throw fail(500, "NO_STATE", "The content state is missing.");
  return row;
}

export async function getPublishStatus(c: Ctx): Promise<PublishStatus> {
  return statusFrom(await readState(c), hookUrl(c.env.DEPLOY_HOOK_URL) !== null);
}

export async function requestPublish(c: Ctx): Promise<PublishStatus> {
  const hook = hookUrl(c.env.DEPLOY_HOOK_URL);
  if (!hook) throw fail(503, "PUBLISH_NOT_CONFIGURED", "Publishing is not set up on this site yet.");
  const before = await readState(c);
  if (statusFrom(before, true).state === "current") throw fail(409, "NOTHING_TO_PUBLISH", "The live site already shows everything.");

  // Claim the slot first: one request a minute, even if two arrive together.
  const t = Date.now();
  const claim = await c.env.DB
    .prepare("UPDATE content_state SET requested_version = version, requested_at = ?1, publish_attempts = 1 WHERE id = 1 AND (requested_at IS NULL OR requested_at < ?2)")
    .bind(new Date(t).toISOString(), new Date(t - MIN_GAP_MS).toISOString())
    .run();
  if (!claim.meta.changes) throw fail(429, "TOO_SOON", "A publish was just requested. Wait a minute.", undefined, undefined, { "Retry-After": "60" });

  let ok = false;
  try {
    const res = await fetch(hook, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000) });
    ok = res.ok;
    await res.body?.cancel();
  } catch {
    ok = false;
  }
  if (!ok) {
    // Give the slot back so the owner can try again straight away.
    await c.env.DB.prepare("UPDATE content_state SET requested_version = ?1, requested_at = ?2, publish_attempts = ?3 WHERE id = 1").bind(before.requested_version, before.requested_at, before.publish_attempts ?? 0).run();
    audit(c, "publish_failed", "site");
    throw fail(502, "PUBLISH_FAILED", "The publish request did not go through. Try again in a moment.");
  }
  audit(c, "publish", "site", undefined, { version: before.version });
  return statusFrom(await readState(c), true);
}

/**
 * Called by the scheduled run. Asks for a rebuild when there are saved changes that nobody has asked to
 * publish yet and the owner has stopped editing. A rebuild that was asked for but has not reached the live
 * site 15 minutes later (it failed) is asked for again, at most MAX_ATTEMPTS times for the same changes, so
 * a short failure heals by itself and a broken build cannot loop.
 */
export async function autoPublishIfDue(env: Pick<AdminEnv, "DB" | "DEPLOY_HOOK_URL">): Promise<string> {
  const hook = hookUrl(env.DEPLOY_HOOK_URL);
  if (!hook) return "not-configured";
  const row = await env.DB.prepare("SELECT version, requested_version, requested_at, publish_attempts, updated_at FROM content_state WHERE id = 1").first<StateRow & { updated_at: string }>();
  if (!row) return "no-state";
  const live = Number(buildInfo.contentVersion) || 0;
  if (row.version <= live) return "current";
  const now = Date.now();
  const attempts = row.publish_attempts ?? 0;
  let claim: D1Result;
  if ((row.requested_version ?? 0) >= row.version) {
    // Already asked for. Ask again only when that build has clearly not arrived (it failed).
    const since = row.requested_at ? now - Date.parse(row.requested_at) : Infinity;
    if (since < BUILDING_WINDOW_MS) return "already-requested";
    if (attempts >= MAX_ATTEMPTS) return "gave-up";
    // Claim this retry (the same requested_at the read saw), so two runs at once retry only once.
    claim = await env.DB
      .prepare("UPDATE content_state SET requested_at = ?1, publish_attempts = ?2 WHERE id = 1 AND requested_at IS ?3 AND publish_attempts = ?4")
      .bind(new Date(now).toISOString(), attempts + 1, row.requested_at, attempts)
      .run();
  } else {
    if (now - Date.parse(`${row.updated_at.replace(" ", "T")}Z`) < QUIET_MS) return "still-editing";
    // Claim these exact changes first, so two runs at once ask only once.
    claim = await env.DB
      .prepare("UPDATE content_state SET requested_version = ?1, requested_at = ?2, publish_attempts = 1 WHERE id = 1 AND version = ?1 AND (requested_version IS NULL OR requested_version < ?1)")
      .bind(row.version, new Date(now).toISOString())
      .run();
  }
  if (!claim.meta.changes) return "changed-meanwhile";
  let ok = false;
  try {
    const res = await fetch(hook, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000) });
    ok = res.ok;
    await res.body?.cancel();
  } catch {
    ok = false;
  }
  if (!ok) {
    await env.DB.prepare("UPDATE content_state SET requested_version = ?1, requested_at = ?2, publish_attempts = ?3 WHERE id = 1").bind(row.requested_version, row.requested_at, attempts).run();
    console.error("auto publish: the publish request did not go through");
    return "failed";
  }
  console.log(`auto publish: asked for a rebuild of content version ${row.version} (attempt ${(row.requested_version ?? 0) >= row.version ? attempts + 1 : 1})`);
  return "requested";
}
