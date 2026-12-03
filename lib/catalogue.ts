// The catalogue (categories, nested subcategories, products) for the
// Collection pages, read from D1 in one batch at build time. Pages are
// pre-rendered, so visitors never wait on the database. The logic itself
// (tree, photos) is in lib/catalogue-core.ts, which the Worker shares to
// show saved photo changes at once (lib/live-images.ts).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { build, catalogueStatements, type Catalogue, type CatRow, type ImgRow, type ProdRow, type SubRow } from "./catalogue-core";
import { buildMediaIndex, type MediaIndex, type MediaRow } from "./media";

export * from "./catalogue-core";

/**
 * Read once per build: every page uses the same data. `next dev` reads again
 * on each request, so database changes show without a restart.
 */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => (process.env.NODE_ENV === "production" ? (cached ??= load()) : load());
}

/** The `media` table: widths and shape of every uploaded photo. */
export const getMediaIndex = once(async (): Promise<MediaIndex> => {
  const { env } = await getCloudflareContext({ async: true });
  const { results } = await env.DB.prepare("SELECT key, widths, width, height FROM media").all<MediaRow>();
  return buildMediaIndex(results);
});

export const getCatalogue = once(load);

async function load(): Promise<Catalogue> {
  const { env } = await getCloudflareContext({ async: true });
  const [cats, subs, prods, imgs, media] = await env.DB.batch(catalogueStatements(env.DB));
  return build(cats.results as CatRow[], subs.results as SubRow[], prods.results as ProdRow[], imgs.results as ImgRow[], media.results as MediaRow[]);
}
