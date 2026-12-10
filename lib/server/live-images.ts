// Live photos, server side (see lib/live-images.ts for the whole picture).
//
//   refreshLiveImages()   after a dashboard save: works out the photo of every photo place with the
//                         build's own code (lib/catalogue-core.ts), stores the ones that changed in D1
//                         (live_images, stamped with the content version; two D1 queries in all), then
//                         publishes the places that differ from this build as one small JSON object in
//                         R2 (LIVE_OBJECT). The dashboard calls it right after such a save, in its own
//                         request (POST /api/admin/live/refresh), so neither request nears the 10 ms CPU
//                         limit; the R2 write is conditional on the ETag it read, so overlapping refreshes
//                         never leave an older list.
//   readLiveDelta()       on a page view: one R2 read of that object (usually a short "not changed"
//                         answer, see lastRead). R2 is strongly consistent worldwide, so the next page
//                         view anywhere sees the new list. Pages do not read D1: locally an R2 read
//                         cost about a third of the CPU of a D1 query (docs/admin-architecture.md).
//   applyLiveImages()     when that list is not empty: rewrites the photo attributes of the marked
//                         elements while the page streams (HTMLRewriter), and adds the list as a JSON
//                         block for the page's own scripts. When the build manifest says none of the
//                         page's photo places is in the list, only the JSON block is added (the
//                         rewriter then handles <head> alone).
// The object's key is outside m/, so the photo handlers (serveMedia, the sweep) never serve or delete it.
import { SITE_IMAGE_SLOTS } from "../admin-api";
import buildInfo from "../build-info.json";
import {
  SITE_IMAGES_SQL,
  build,
  photoStatements,
  sitePhotoValue,
  type CatRow,
  type CatalogueNode,
  type ImgRow,
  type ProdRow,
  type SiteImageRow,
  type SubRow,
} from "../catalogue-core";
import { LIVE_DATA_ID, encodeLiveMap, fitsFrame, livePlace, parseLiveMap, sourceFor, type ImageSource, type LiveMap, type LiveValue } from "../live-images";
import { buildMediaIndex, type MediaRow } from "../media";
import type { AdminEnv } from "./env";

/** The published list of changed photos, in the MEDIA bucket. */
export const LIVE_OBJECT = "live/images.json";

/** The content version the running site was built from (0 locally). */
const BUILT_FROM = Number(buildInfo.contentVersion) || 0;
/** A page view waits at most this long for the list; after that it is served as built. */
const READ_TIMEOUT_MS = 1500;

/** Key order k, w, W, H, so the stored text of an unchanged photo is always the same. */
const text = (v: LiveValue | null) => (v ? JSON.stringify({ k: v.k, w: v.w, W: v.W, H: v.H }) : null);

/** Every photo place and its photo now. */
function currentPhotos(cats: CatRow[], subs: SubRow[], prods: ProdRow[], imgs: ImgRow[], mediaRows: MediaRow[], siteRows: SiteImageRow[]): Map<string, LiveValue | null> {
  const media = buildMediaIndex(mediaRows);
  const catalogue = build(cats, subs, prods, imgs, media, { sources: false });
  const out = new Map<string, LiveValue | null>();
  const walk = (n: CatalogueNode) => {
    out.set(n.place, n.imageValue);
    n.children.forEach(walk);
  };
  catalogue.categories.forEach(walk);
  for (const p of catalogue.products) out.set(p.place, p.cover);
  const chosen = new Map(siteRows.map((r) => [r.slot, r]));
  for (const { slot } of SITE_IMAGE_SLOTS) out.set(livePlace.site(slot), sitePhotoValue(slot, chosen.get(slot), media));
  return out;
}

/** The ETag of the list this Worker instance wrote last (see the publish step). */
let lastPut: string | null = null;

/** What the list object in R2 holds. */
type Published = { built: number; version: number; places: LiveMap };

/**
 * Stores the photo of every place that changed (D1, live_images), then publishes the places that differ
 * from this build as one small object in R2 (LIVE_OBJECT). Called after each dashboard save that can
 * change a photo (worker/admin.ts) and by the scheduled run when a save's refresh did not finish.
 */
export async function refreshLiveImages(env: Pick<AdminEnv, "DB" | "MEDIA">): Promise<{ version: number; changed: number; published: number }> {
  const db = env.DB;
  const [state, cats, subs, prods, imgs, media, site, stored] = await db.batch([
    db.prepare("SELECT version FROM content_state WHERE id = 1"),
    ...photoStatements(db),
    db.prepare(SITE_IMAGES_SQL),
    db.prepare("SELECT place, value, version FROM live_images"),
  ]);
  const version = (state.results[0] as { version: number } | undefined)?.version ?? 0;
  const now = currentPhotos(
    cats.results as CatRow[],
    subs.results as SubRow[],
    prods.results as ProdRow[],
    imgs.results as ImgRow[],
    media.results as MediaRow[],
    site.results as SiteImageRow[],
  );
  const before = new Map((stored.results as { place: string; value: string | null; version: number }[]).map((r) => [r.place, r]));
  const changed: { p: string; v: string | null }[] = [];
  const places: LiveMap = {};
  for (const [place, value] of now) {
    const t = text(value);
    const row = before.get(place);
    const isNew = !row || row.value !== t;
    if (isNew) changed.push({ p: place, v: t });
    // In the list when the photo changed after the version this build was made from.
    if ((isNew ? version : row.version) > BUILT_FROM) places[place] = value;
  }
  const writes: D1PreparedStatement[] = [];
  // Places that no longer exist (deleted or hidden) are dropped, unless a newer refresh wrote them.
  if ([...before.keys()].some((place) => !now.has(place))) {
    writes.push(
      db.prepare("DELETE FROM live_images WHERE place NOT IN (SELECT value FROM json_each(?1)) AND version <= ?2").bind(JSON.stringify([...now.keys()]), version),
    );
  }
  if (changed.length > 0) {
    // One statement for all of them; an older refresh finishing late never overwrites a newer one.
    writes.unshift(
      db
        .prepare(
          `INSERT INTO live_images (place, value, version)
           SELECT json_extract(e.value, '$.p'), json_extract(e.value, '$.v'), ?2 FROM json_each(?1) e WHERE true
           ON CONFLICT(place) DO UPDATE SET value = excluded.value, version = excluded.version WHERE excluded.version >= live_images.version`,
        )
        .bind(JSON.stringify(changed), version),
    );
  }
  // The version this refresh worked out. If the publish below does not finish, the list in R2 stays older
  // than this and the scheduled run sees it (refreshLiveImagesIfStale). One D1 call for all writes.
  writes.push(db.prepare("UPDATE content_state SET live_version = MAX(live_version, ?1) WHERE id = 1").bind(version));
  await db.batch(writes);

  // Publish. Every write is conditional on the ETag of the object it replaces, so two overlapping refreshes
  // can never leave the older list behind: the loser reads again and compares versions. The first try uses
  // the ETag this instance wrote last (no extra read in the usual case); our own last list is never newer.
  const body: Published = { built: BUILT_FROM, version, places };
  const options = { httpMetadata: { contentType: "application/json" }, customMetadata: { version: String(version), built: String(BUILT_FROM) } };
  let published = false;
  if (lastPut) {
    const put = await env.MEDIA.put(LIVE_OBJECT, JSON.stringify(body), { ...options, onlyIf: { etagMatches: lastPut } });
    if (put) {
      lastPut = put.etag;
      published = true;
    }
  }
  for (let attempt = 0; attempt < 4 && !published; attempt++) {
    const head = await env.MEDIA.head(LIVE_OBJECT);
    if (head && Number(head.customMetadata?.version ?? -1) > version && Number(head.customMetadata?.built ?? -1) === BUILT_FROM) {
      published = true; // a newer list is already there
      break;
    }
    const put = await env.MEDIA.put(LIVE_OBJECT, JSON.stringify(body), { ...options, ...(head ? { onlyIf: { etagMatches: head.etag } } : {}) });
    if (put) {
      lastPut = put.etag;
      published = true;
    }
  }
  if (!published) throw new Error("live list busy");
  return { version, changed: changed.length, published: Object.keys(places).length };
}

/**
 * For the scheduled run: refresh when content changed since the last refresh, or when the list in R2
 * was made for another build (after a deploy, places the new build already shows drop out of it).
 */
export async function refreshLiveImagesIfStale(env: Pick<AdminEnv, "DB" | "MEDIA">): Promise<string> {
  const [row, head] = await Promise.all([
    env.DB.prepare("SELECT version, live_version FROM content_state WHERE id = 1").first<{ version: number; live_version: number }>(),
    env.MEDIA.head(LIVE_OBJECT),
  ]);
  if (!row) return "no-state";
  const otherBuild = head !== null && Number(head.customMetadata?.built ?? -1) !== BUILT_FROM;
  // A list older than the last worked-out version: that refresh's publish did not finish.
  const behind = Number(head?.customMetadata?.version ?? -1) < row.live_version;
  if (row.live_version >= row.version && !otherBuild && !behind) return "current";
  const { changed, published } = await refreshLiveImages(env);
  return `refreshed (${changed} changed, ${published} in the list)`;
}

// The list as last read by this Worker instance, with its R2 ETag: while the ETag is the same, R2 sends no
// body and the parsed list is reused, so a page view costs one small R2 read.
let lastRead: { etag: string; map: LiveMap } | null = null;

function parsePublished(text: string): LiveMap {
  try {
    const body = JSON.parse(text) as Partial<Published>;
    return body && typeof body === "object" && body.places && typeof body.places === "object" ? parseLiveMap(JSON.stringify(body.places)) : {};
  } catch {
    return {};
  }
}

/**
 * The photo places whose photo changed since this build. Empty normally; null when the list could not be
 * read in time (the page is then served as built).
 */
export async function readLiveDelta(env: Pick<AdminEnv, "MEDIA">): Promise<LiveMap | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const known = lastRead;
    const read = env.MEDIA.get(LIVE_OBJECT, known ? { onlyIf: { etagDoesNotMatch: known.etag } } : undefined);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), READ_TIMEOUT_MS);
    });
    const object = await Promise.race([read, timeout]);
    if (object === null) {
      lastRead = null;
      return {};
    }
    // No body: the ETag still matches the list read before.
    if (!("body" in object)) return known?.map ?? {};
    const map = parsePublished(await object.text());
    lastRead = { etag: object.etag, map };
    return map;
  } catch (e) {
    console.error("live images unavailable", e instanceof Error ? e.message : "unknown");
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}


type Resolved = { source: ImageSource; fits: boolean } | null;
/** The JSON block per list: readLiveDelta hands out the same list object while it is unchanged. */
const BLOCKS = new WeakMap<LiveMap, string>();

/**
 * Page responses: always revalidated by the browser (no-cache), so a photo change shows on the next load.
 * With changes: the marked photo elements are rewritten as the page streams, the list is added for the
 * page's scripts, and the validators are dropped (the body is not the built file any more).
 * `places` (from the build manifest, scripts/page-manifest.mjs) are the photo places on this page: when none
 * of them changed, only the list is added in <head> and no photo element is looked at.
 */
export function applyLiveImages(res: Response, delta: LiveMap | null, method: string, places?: string[]): Response {
  if (res.status !== 200 || !(res.headers.get("Content-Type") ?? "").includes("text/html")) return res;
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "no-cache");
  if (!delta || method !== "GET" || Object.keys(delta).length === 0) return out;

  let block = BLOCKS.get(delta);
  if (block === undefined) {
    block = `<script type="application/json" id="${LIVE_DATA_ID}">${encodeLiveMap(delta)}</script>`;
    BLOCKS.set(delta, block);
  }
  const data = block;
  let added = false;
  const head: HTMLRewriterElementContentHandlers = {
    element(el) {
      if (added) return;
      added = true;
      el.append(data, { html: true });
    },
  };

  if (places && !places.some((place) => Object.prototype.hasOwnProperty.call(delta, place))) {
    // The page's scripts still get the list (client navigation to a page that has a changed photo).
    const rewritten = new HTMLRewriter().on("head", head).transform(out);
    for (const name of ["ETag", "Last-Modified", "Content-Length"]) rewritten.headers.delete(name);
    return rewritten;
  }

  const memo = new Map<string, Resolved>();
  /** undefined: the place did not change, leave the element as built. */
  const resolve = (place: string | null): Resolved | undefined => {
    if (!place || !Object.prototype.hasOwnProperty.call(delta, place)) return undefined;
    if (!memo.has(place)) {
      const v = delta[place];
      memo.set(place, v ? { source: sourceFor(v), fits: fitsFrame(v.W, v.H) } : null);
    }
    return memo.get(place);
  };
  const rewritten = new HTMLRewriter()
    .on("head", head)
    .on("img[data-live]", {
      element(el) {
        const r = resolve(el.getAttribute("data-live"));
        if (r === undefined) return;
        // React writes "srcSet"; remove both spellings so only one srcset is ever left.
        el.removeAttribute("srcSet");
        el.removeAttribute("srcset");
        if (r) {
          el.setAttribute("src", r.source.src);
          el.setAttribute("srcset", r.source.srcSet);
          el.setAttribute("width", String(r.source.width));
          el.setAttribute("height", String(r.source.height));
          el.removeAttribute("hidden");
          if (el.hasAttribute("data-fit")) el.setAttribute("data-fit", r.fits ? "cover" : "contain");
        } else {
          el.removeAttribute("src");
          el.setAttribute("hidden", "");
        }
      },
    })
    .on("img[data-live-bg]", {
      element(el) {
        const r = resolve(el.getAttribute("data-live-bg"));
        if (r === undefined) return;
        if (r && !r.fits) {
          el.setAttribute("src", r.source.src);
          el.removeAttribute("hidden");
        } else {
          el.removeAttribute("src");
          el.setAttribute("hidden", "");
        }
      },
    })
    .on("[data-live-empty]", {
      element(el) {
        const r = resolve(el.getAttribute("data-live-empty"));
        if (r === undefined) return;
        if (r) el.setAttribute("hidden", "");
        else el.removeAttribute("hidden");
      },
    })
    .transform(out);
  for (const name of ["ETag", "Last-Modified", "Content-Length"]) rewritten.headers.delete(name);
  return rewritten;
}
