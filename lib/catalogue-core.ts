// The catalogue logic without any Next.js or OpenNext import, so both the
// build (lib/catalogue.ts) and the Worker (lib/server/live-images.ts) use the
// exact same code: a photo the Worker shows at once is the photo the next
// build bakes into the page.
//
// Shape: category -> subcategories (any depth) -> products. A product sits
// in the deepest subcategory it belongs to, or directly in a category that
// is a single collection (Wallpapers, Cushions).
// Photos:
//   - Collection card: its own upload; otherwise its default photo
//     (CATEGORY_CARD_DEFAULTS); collections with no default use the first
//     photo inside them. "none" (NO_PHOTO) means no photo at all.
//   - Type: its own photo, otherwise the first design photo inside it,
//     otherwise none (a neutral tile).
//   - Design: its first photo; with none, its type's photo (else its collection's), never an empty frame.
import { NO_PHOTO, categoryCardDefaultFor, defaultFor } from "./admin-api";
import { livePlace, sourceFor, type ImageSource, type LiveValue } from "./live-images";
import { buildMediaIndex, imageSource, liveValueOf, type MediaIndex, type MediaRow } from "./media";

export type ProductImage = { key: string; width: number; height: number; alt: string | null; source: ImageSource | null };
export type Product = {
  id: number;
  /** Live photo place of its main photo (lib/live-images.ts). */
  place: string;
  slug: string;
  name: string;
  description: string | null;
  images: ProductImage[];
  /** The main photo (first one), with the shape stored for it; null when there is none. */
  cover: LiveValue | null;
  /** Where it sits, e.g. ["Curtains", "Sheer", "Organza"]. */
  trail: string[];
  /** URL of the collection it sits in. */
  href: string;
  /** Slug of its child of the page being viewed (for the filter chips). */
  leafId: number | null;
};
export type CatalogueNode = {
  id: number;
  /** Live photo place of its card (lib/live-images.ts). */
  place: string;
  slug: string;
  /** Short name: the menu, the breadcrumb and the Home cards ("Suede"). */
  name: string;
  /** Title on its own page and on its card ("Suede Upholstery Fabric"): the heading, or the name when there is none. */
  title: string;
  description: string | null;
  imageKey: string | null;
  /** The card photo, or null when there is none. */
  imageValue: LiveValue | null;
  /** The photo ready for <img>, or null when there is none. */
  image: ImageSource | null;
  href: string;
  /** Names from the category down to this node. */
  trail: { name: string; href: string }[];
  children: CatalogueNode[];
  productCount: number;
};
export type CatalogueCategory = CatalogueNode & {
  tagline: string | null;
  heroKey: string | null;
  /** Wide photo for the top of the collection's page. */
  heroImage: ImageSource | null;
};
export type Catalogue = {
  categories: CatalogueCategory[];
  products: (Product & { categoryId: number; subcategoryId: number | null })[];
  /** Every subcategory by id. */
  nodes: Map<number, CatalogueNode>;
};

export type CatRow = { id: number; slug: string; name: string; heading: string | null; tagline: string | null; image_key: string | null; hero_image_key: string | null };
export type SubRow = { id: number; category_id: number; parent_id: number | null; slug: string; name: string; heading: string | null; description: string | null; image_key: string | null };
export type ProdRow = { id: number; category_id: number; subcategory_id: number | null; slug: string; name: string; description: string | null };
export type ImgRow = { product_id: number; image_key: string; width: number; height: number; alt: string | null };
export type SiteImageRow = { slot: string; media_key: string; alt: string | null };

/** The five reads build() takes, in its argument order. */
export function catalogueStatements(db: D1Database): D1PreparedStatement[] {
  return [
    db.prepare("SELECT id, slug, name, heading, tagline, image_key, hero_image_key FROM categories WHERE visible = 1 ORDER BY position, id"),
    db.prepare("SELECT id, category_id, parent_id, slug, name, heading, description, image_key FROM subcategories WHERE visible = 1 ORDER BY position, id"),
    db.prepare("SELECT id, category_id, subcategory_id, slug, name, description FROM products WHERE visible = 1 ORDER BY position, id"),
    db.prepare("SELECT product_id, image_key, width, height, alt FROM product_images ORDER BY product_id, position, id"),
    db.prepare("SELECT key, widths, width, height FROM media"),
  ];
}

/**
 * The same five reads, cut down to what decides the photos (for the Worker's refresh after a save, which
 * must stay cheap): no text columns, only each design's first photo, and only the library rows in use.
 * build() gives the same photo for every place as with catalogueStatements(); names and links are empty.
 */
export function photoStatements(db: D1Database): D1PreparedStatement[] {
  return [
    db.prepare("SELECT id, slug, '' AS name, NULL AS heading, NULL AS tagline, image_key, NULL AS hero_image_key FROM categories WHERE visible = 1 ORDER BY position, id"),
    db.prepare("SELECT id, category_id, parent_id, '' AS slug, '' AS name, NULL AS heading, NULL AS description, image_key FROM subcategories WHERE visible = 1 ORDER BY position, id"),
    db.prepare("SELECT id, category_id, subcategory_id, '' AS slug, '' AS name, NULL AS description FROM products WHERE visible = 1 ORDER BY position, id"),
    db.prepare(
      `SELECT product_id, image_key, width, height, NULL AS alt FROM (
         SELECT product_id, image_key, width, height, ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY position, id) AS n FROM product_images
       ) WHERE n = 1`,
    ),
    db.prepare(
      `SELECT key, widths, width, height FROM media WHERE key IN (
         SELECT image_key FROM categories UNION SELECT image_key FROM subcategories UNION SELECT image_key FROM product_images UNION SELECT media_key FROM site_images)`,
    ),
  ];
}

/** The chosen photos of the replaceable site places. */
export const SITE_IMAGES_SQL = "SELECT slot, media_key, alt FROM site_images WHERE media_key IS NOT NULL";

/**
 * The photo of a replaceable site place: "none" hides it, a chosen photo that
 * can be found shows, otherwise the place's default photo.
 */
export function sitePhotoValue(slot: string, row: SiteImageRow | undefined, media: MediaIndex): LiveValue | null {
  if (row?.media_key === NO_PHOTO) return null;
  return (row && liveValueOf(row.media_key, media)) || liveValueOf(defaultFor(slot), media);
}

/** A design's main photo with the shape stored for it (the frame uses that shape). */
function coverOf(first: ProductImage | undefined, media: MediaIndex): LiveValue | null {
  const v = first ? liveValueOf(first.key, media) : null;
  if (!v || !first) return null;
  return { ...v, W: first.width > 0 ? first.width : v.W, H: first.height > 0 ? first.height : v.H };
}

/**
 * The catalogue with every photo. `sources: false` (the live photo refresh) skips the ready-for-<img>
 * values (srcset strings), which only pages need; every place's photo (imageValue, cover) is the same.
 */
export function build(cats: CatRow[], subs: SubRow[], prods: ProdRow[], imgs: ImgRow[], mediaRows: MediaIndex | MediaRow[], { sources = true } = {}): Catalogue {
  const media = Array.isArray(mediaRows) ? buildMediaIndex(mediaRows) : mediaRows;
  const imagesOf = new Map<number, ProductImage[]>();
  for (const i of imgs) {
    const list = imagesOf.get(i.product_id) ?? [];
    list.push({ key: i.image_key, width: i.width, height: i.height, alt: i.alt, source: sources ? imageSource(i.image_key, media) : null });
    imagesOf.set(i.product_id, list);
  }
  const products: Catalogue["products"] = [];

  const categories = cats.map((c) => {
    const base = `/collection/${c.slug}`;
    const makeNode = (s: SubRow, parentHref: string, parentTrail: CatalogueNode["trail"]): CatalogueNode => {
      const href = `${parentHref}/${s.slug}`;
      const trail = [...parentTrail, { name: s.name, href }];
      const children = subs.filter((x) => x.parent_id === s.id).map((x) => makeNode(x, href, trail));
      return {
        id: s.id,
        place: livePlace.type(s.id),
        slug: s.slug,
        name: s.name,
        title: s.heading?.trim() || s.name,
        description: s.description,
        imageKey: s.image_key,
        imageValue: null,
        image: null,
        href,
        trail,
        children,
        productCount: 0,
      };
    };
    const node: CatalogueCategory = {
      id: c.id,
      place: livePlace.category(c.id),
      slug: c.slug,
      name: c.name,
      title: c.heading?.trim() || c.name,
      description: c.tagline,
      tagline: c.tagline,
      imageKey: c.image_key,
      imageValue: null,
      image: null,
      heroKey: c.hero_image_key,
      heroImage: sources ? imageSource(c.hero_image_key, media) : null,
      href: base,
      trail: [{ name: c.name, href: base }],
      children: [],
      productCount: 0,
    };
    node.children = subs.filter((s) => s.category_id === c.id && s.parent_id === null).map((s) => makeNode(s, base, node.trail));
    return node;
  });

  // Find each node by subcategory id, so products can be placed.
  const nodeById = new Map<number, CatalogueNode>();
  const walk = (n: CatalogueNode) => {
    nodeById.set(n.id, n);
    n.children.forEach(walk);
  };
  categories.forEach((c) => c.children.forEach(walk));

  for (const p of prods) {
    const cat = categories.find((c) => c.id === p.category_id);
    if (!cat) continue;
    // A product in a hidden subcategory (or one inside a hidden one) is hidden too.
    if (p.subcategory_id !== null && !nodeById.has(p.subcategory_id)) continue;
    const leaf = p.subcategory_id !== null ? nodeById.get(p.subcategory_id) ?? null : null;
    const images = imagesOf.get(p.id) ?? [];
    products.push({
      id: p.id,
      place: livePlace.design(p.id),
      slug: p.slug,
      name: p.name,
      description: p.description,
      images,
      cover: coverOf(images[0], media),
      trail: leaf ? leaf.trail.slice(1).map((t) => t.name) : [],
      href: leaf ? leaf.href : cat.href,
      leafId: null,
      categoryId: p.category_id,
      subcategoryId: leaf ? leaf.id : null,
    });
  }

  // List products in catalogue order: by category, then by where their
  // collection sits in the tree, then by their own position (SQL order).
  const order = new Map<number, number>();
  let n = 0;
  const number = (node: CatalogueNode) => {
    order.set(node.id, ++n);
    node.children.forEach(number);
  };
  categories.forEach((c) => c.children.forEach(number));
  const catOrder = new Map(categories.map((c, i) => [c.id, i]));
  const sqlOrder = new Map(products.map((p, i) => [p.id, i]));
  products.sort(
    (a, b) =>
      (catOrder.get(a.categoryId) ?? 0) - (catOrder.get(b.categoryId) ?? 0) ||
      (a.subcategoryId === null ? 0 : order.get(a.subcategoryId) ?? 0) - (b.subcategoryId === null ? 0 : order.get(b.subcategoryId) ?? 0) ||
      (sqlOrder.get(a.id) ?? 0) - (sqlOrder.get(b.id) ?? 0),
  );

  const setImage = (n: CatalogueNode) => {
    n.imageValue = liveValueOf(n.imageKey, media);
    n.image = sources && n.imageValue ? sourceFor(n.imageValue) : null;
  };
  // Counts and cover photos, bottom up.
  const finish = (n: CatalogueNode, own: (pid: number | null) => boolean) => {
    n.children.forEach((ch) => finish(ch, (sid) => sid === ch.id));
    const direct = products.filter((p) => own(p.subcategoryId));
    n.productCount = direct.length + n.children.reduce((sum, ch) => sum + ch.productCount, 0);
    if (!n.imageKey) {
      n.imageKey = direct.find((p) => p.images[0])?.images[0].key ?? n.children.find((ch) => ch.imageKey)?.imageKey ?? null;
    }
    setImage(n);
  };
  for (const c of categories) {
    // Category level: its "direct" products are the ones with no
    // subcategory, counted here rather than in finish(). The card shows its
    // own upload, else its default photo, and only then a photo from inside.
    const own = c.imageKey;
    c.imageKey = null;
    finish(c, () => false);
    c.productCount = products.filter((p) => p.categoryId === c.id).length;
    c.imageKey =
      own ?? categoryCardDefaultFor(c.slug) ?? c.imageKey ?? products.find((p) => p.categoryId === c.id && p.images[0])?.images[0].key ?? null;
    setImage(c);
  }

  // A design with no photo of its own shows its type's photo (else its collection's), so a design never
  // shows an empty frame: removing a design's last photo brings this default back, like Remove does for
  // collection cards and site places. Same value in the build and in the live photo list.
  for (const p of products) {
    if (p.cover) continue;
    const leaf = p.subcategoryId !== null ? nodeById.get(p.subcategoryId) : undefined;
    p.cover = leaf?.imageValue ?? categories.find((c) => c.id === p.categoryId)?.imageValue ?? null;
  }

  return { categories, products, nodes: nodeById };
}

/** Every page path below /collection, for generateStaticParams. */
export function allPaths(catalogue: Catalogue): string[][] {
  const out: string[][] = [];
  const walk = (n: CatalogueNode, path: string[]) => {
    const here = [...path, n.slug];
    out.push(here);
    n.children.forEach((ch) => walk(ch, here));
  };
  catalogue.categories.forEach((c) => walk(c, []));
  return out;
}

/** The category and node for a path like ["curtains-blinds", "curtains", "sheer"]. */
export function findNode(catalogue: Catalogue, path: string[]): { category: CatalogueCategory; node: CatalogueNode } | null {
  const category = catalogue.categories.find((c) => c.slug === path[0]);
  if (!category) return null;
  let node: CatalogueNode = category;
  for (const slug of path.slice(1)) {
    const next: CatalogueNode | undefined = node.children.find((c) => c.slug === slug);
    if (!next) return null;
    node = next;
  }
  return { category, node };
}

/**
 * Products inside a node (any depth), each tagged with which of the node's
 * children it falls under, for the filter chips.
 */
export function productsIn(catalogue: Catalogue, category: CatalogueCategory, node: CatalogueNode): Product[] {
  const childOf = new Map<number, number>();
  const mark = (n: CatalogueNode, top: number) => {
    childOf.set(n.id, top);
    n.children.forEach((ch) => mark(ch, top));
  };
  node.children.forEach((ch) => mark(ch, ch.id));
  const inside = new Set<number>();
  const collect = (n: CatalogueNode) => {
    inside.add(n.id);
    n.children.forEach(collect);
  };
  if (node !== category) collect(node);
  return catalogue.products
    .filter((p) => p.categoryId === category.id && (node === category || (p.subcategoryId !== null && inside.has(p.subcategoryId))))
    .map((p) => ({ ...p, leafId: p.subcategoryId !== null ? childOf.get(p.subcategoryId) ?? null : null }));
}
