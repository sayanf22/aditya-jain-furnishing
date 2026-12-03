// Worker entry point (OpenNext "custom worker").
//
// Requests are split in two so a page view stays cheap on the Workers Free
// plan (10 ms CPU per request):
//   /api/*    -> small hand-written handlers in worker/api.ts. They never load
//               the Next.js server, so form posts and dashboard calls stay
//               well under the CPU limit even on a cold start.
//   /m/*      -> photos from R2 that the last build did not copy next to the
//               pages (lib/server/media.ts).
//   all else  -> the OpenNext handler. Pre-rendered pages are answered from
//               Workers Static Assets by cache interception, also without
//               loading the Next.js server. Photo changes saved since the
//               build are applied to the page as it streams
//               (lib/server/live-images.ts).
//
// Because of this split, API endpoints live in worker/, not in app/api/.

// `.open-next/worker.js` is generated at build time, so it may not exist
// when type-checking a fresh clone.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { default as nextHandler } from "../.open-next/worker.js";
import type { AdminEnv } from "../lib/server/env";
import { isAdminPath, withSecurityHeaders } from "../lib/server/headers";
import { applyLiveImages, readLiveDelta, refreshLiveImagesIfStale } from "../lib/server/live-images";
import { serveMedia } from "../lib/server/media";
import { autoPublishIfDue } from "../lib/server/publish";
import { handleApi } from "./api";

/**
 * A visitor loading a public page: GET or HEAD, not a client navigation (RSC), not the dashboard, not a
 * build file, and no file extension (robots.txt, sitemap.xml and the like have no photos).
 */
function isPageRequest(request: Request, pathname: string): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (request.headers.has("RSC") || isAdminPath(pathname) || pathname.startsWith("/_next/")) return false;
  return !pathname.slice(pathname.lastIndexOf("/") + 1).includes(".");
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return handleApi(request, env as unknown as AdminEnv, ctx, pathname);
    }
    if (pathname.startsWith("/m/")) {
      return serveMedia(request, env as unknown as AdminEnv, pathname, ctx);
    }
    // Headers in public/_headers only reach files served straight from static
    // assets, so pages answered here get the same ones added in code.
    if (!isPageRequest(request, pathname)) return withSecurityHeaders(await nextHandler.fetch(request, env, ctx), pathname);
    // Pages: photo changes saved since this build are applied as the page streams (lib/server/live-images.ts).
    // The list is read while the page is fetched, so the database read adds no wait of its own.
    const deltaRead = readLiveDelta(env as unknown as AdminEnv);
    let res: Response = await nextHandler.fetch(request, env, ctx);
    const delta = await deltaRead;
    if (res.status === 304 && delta && Object.keys(delta).length > 0) {
      // The browser's copy was built without these photo changes: send the page again in full.
      await res.body?.cancel();
      const fresh = new Headers(request.headers);
      fresh.delete("If-None-Match");
      fresh.delete("If-Modified-Since");
      res = await nextHandler.fetch(new Request(request, { headers: fresh }), env, ctx);
    }
    return applyLiveImages(await withSecurityHeaders(res, pathname), delta, request.method);
  },
  // Every 3 minutes (wrangler.jsonc triggers.crons): publish saved dashboard changes once editing has stopped,
  // and redo a photo refresh that a save could not finish.
  async scheduled(_controller, env, ctx) {
    // One after the other: the publish (small) is sent before the photo refresh does its larger work, so
    // even if the refresh ever ran out of CPU the publish has already gone out.
    ctx.waitUntil(
      (async () => {
        await autoPublishIfDue(env as unknown as AdminEnv).catch((e) => console.error("auto publish error", e instanceof Error ? e.name : "unknown"));
        await refreshLiveImagesIfStale(env as unknown as AdminEnv).catch((e) => console.error("live images refresh error", e instanceof Error ? e.name : "unknown"));
      })(),
    );
  },
} satisfies ExportedHandler<CloudflareEnv>;
