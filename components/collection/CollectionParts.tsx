// Server-rendered pieces of the Collection pages: the breadcrumb trail,
// the collection tree (sidebar on desktop, "Browse collections" panel on
// phones) that shows where the visitor is and where they can go, the cards
// for the types inside a page, and the plain-data form of products for the
// ProductBrowser. Plain <a> links: every Collection page is pre-rendered.
import type { CatalogueCategory, CatalogueNode, Product } from "@/lib/catalogue";
import { sourceFor } from "@/lib/live-images";
import { ArrowRightIcon, ChevronRightIcon } from "../icons";
import { RevealImage } from "../RevealImage";
import { SiteLink } from "../SiteLink";
import { CollectionMenu as Menu, CollectionTree, type TreeNode } from "./CollectionTree";
import type { BrowserProduct } from "./ProductBrowser";

/** What a collection holds, as small chips: "4 Types" "69 Designs" (types only when it has any). */
export function Counts({ types: t, designs: d, className = "" }: { types: number; designs: number; className?: string }) {
  const chip = "count-chip inline-flex h-7 items-center gap-1.5 rounded-full border border-ink/10 bg-ivory px-3 text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase";
  return (
    <span className={`flex flex-wrap items-center gap-2 ${className}`}>
      {t > 0 && (
        <span className={chip}>
          <span className="text-[0.82rem] tracking-normal text-terracotta">{t}</span>
          {t === 1 ? "Type" : "Types"}
        </span>
      )}
      <span className={chip}>
        <span className="text-[0.82rem] tracking-normal text-terracotta">{d}</span>
        {d === 1 ? "Design" : "Designs"}
      </span>
    </span>
  );
}

export function Breadcrumbs({ trail }: { trail: { name: string; href: string }[] }) {
  const items = [{ name: "Collection", href: "/collection" }, ...trail];
  return (
    // The sideways scroll box clips what is outside it, so on phones it has 12 px of room above and
    // below (and the same taken off its margin): the links' 44 px touch area fits inside it.
    <nav aria-label="Breadcrumb" className="no-scrollbar -mx-5 overflow-x-auto px-5 max-sm:-my-3 max-sm:py-3 sm:mx-0 sm:px-0">
      <ol className="flex items-center gap-1.5 text-[0.82rem] whitespace-nowrap text-muted">
        {items.map((t, i) => {
          const last = i === items.length - 1;
          return (
            <li key={t.href} className="flex items-center gap-1.5">
              {last ? (
                <span aria-current="page" className="font-medium text-ink">
                  {t.name}
                </span>
              ) : (
                <>
                  <a href={t.href} className="link-line transition-colors duration-300 hover:text-ink">
                    {t.name}
                  </a>
                  <ChevronRightIcon className="h-3.5 w-3.5 text-ink/30" />
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The tree in the slim shape the client component takes. */
function slim(nodes: CatalogueNode[]): TreeNode[] {
  return nodes.map((n) => ({ id: n.id, name: n.name, href: n.href, count: n.productCount, children: slim(n.children) }));
}

/** Desktop: a sticky sidebar with the collection tree. */
export function CollectionSidebar({ categories, current }: { categories: CatalogueCategory[]; current: string }) {
  return (
    <aside className="hidden lg:block">
      <nav aria-label="Collections" className="collection-aside sticky top-28 max-h-[calc(100dvh-8rem)] overflow-y-auto pr-1 pb-6">
        <SiteLink href="/collection" className="mb-3 block px-3 text-[0.72rem] font-semibold tracking-[0.2em] text-muted uppercase hover:text-ink">
          All collections
        </SiteLink>
        <CollectionTree nodes={slim(categories)} current={current} />
      </nav>
    </aside>
  );
}

/** Phones and tablets: the same tree under a "Browse collections" bar. */
export function CollectionMenu({ categories, current, here }: { categories: CatalogueCategory[]; current: string; here: string }) {
  return <Menu nodes={slim(categories)} current={current} here={here} />;
}

// Columns for the type cards (the content column sits beside the sidebar on
// desktops). Two or four types: two across; otherwise three.
const COLS: Record<number, string> = { 1: "sm:grid-cols-2", 2: "sm:grid-cols-2", 4: "sm:grid-cols-2" };
// Card photo widths, so the browser takes the smallest file that fills the card. Content column =
// the screen minus the shell padding (1.25 / 2 / 2.5 / 3rem a side) and, from 1024px, the sidebar
// and its gap (15.5 + 3.5rem; 17 + 5rem from 1280px); then the columns and their gaps (1.5rem, 2rem
// from 1024px). Wider screens have more padding, so these never ask for less than the card shows.
const WIDE_SIZES = "(min-width: 1280px) calc((100vw - 30rem) / 2), (min-width: 1024px) calc((100vw - 26rem) / 2), (min-width: 640px) calc((100vw - 5.5rem) / 2), calc(100vw - 2.5rem)";
const THIRD_SIZES = "(min-width: 1280px) calc((100vw - 32rem) / 3), (min-width: 1024px) calc((100vw - 28rem) / 3), (min-width: 640px) calc((100vw - 5.5rem) / 2), calc(100vw - 2.5rem)";

/** Cards for the types inside a page: photo, heading (or name), description, what's inside. */
export function TypeCards({ nodes, headingId }: { nodes: CatalogueNode[]; headingId: string }) {
  const cols = COLS[nodes.length] ?? "sm:grid-cols-2 lg:grid-cols-3";
  const wide = nodes.length <= 2 || nodes.length === 4;
  return (
    <ul aria-labelledby={headingId} className={`mt-6 grid auto-rows-fr gap-4 sm:mt-8 sm:gap-5 lg:gap-6 ${cols}`}>
      {nodes.map((n, i) => (
        <li key={n.id} className="min-w-0">
          {/* One white card per type, all the same height in a row: the photo inset at the top
              (the same shape on every screen, 16:10 for wide cards, 4:3 otherwise), then the
              name, description and counts, with the counts and arrow on the card's bottom line. */}
          <a href={n.href} className="type-card group flex h-full flex-col rounded-[1.6rem] border border-ink/8 bg-white p-2.5 sm:p-3">
            <RevealImage
              image={n.image}
              place={n.place}
              alt=""
              sizes={wide ? WIDE_SIZES : THIRD_SIZES}
              className={`node-tile-img overflow-hidden rounded-[1.2rem] ${wide ? "aspect-[16/10]" : "aspect-[4/3]"}`}
              delay={Math.min(i, 6)}
            />
            <span className="flex min-w-0 flex-1 flex-col px-2.5 pt-5 pb-2.5 sm:px-4 sm:pt-6 sm:pb-4">
              <span className="block text-[1.12rem] leading-snug font-medium transition-colors duration-300 group-hover:text-terracotta sm:text-[1.25rem]">{n.title}</span>
              {n.description && <span className="mt-1.5 block text-[0.88rem] leading-relaxed text-ink-soft sm:text-[0.92rem]">{n.description}</span>}
              <span className="mt-auto flex items-center justify-between gap-3 pt-5">
                <Counts types={n.children.length} designs={n.productCount} />
                <span className="type-card-arrow flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-ink/12 text-ink">
                  <ArrowRightIcon className="h-4 w-4" />
                </span>
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Products in the plain shape the browser component takes. */
export function toBrowser<T extends Product>(
  products: T[],
  opts: {
    collectionName: (p: T) => string;
    group: (p: T) => number | null;
    describe?: (p: T) => string | null;
    /** The part of the trail to show on cards (default: all of it). */
    trail?: (p: T) => string[];
  },
): BrowserProduct[] {
  return products.map((p) => {
    const first = p.images[0];
    return {
      id: p.id,
      place: p.place,
      name: p.name,
      description: p.description ?? opts.describe?.(p) ?? null,
      trail: (opts.trail ? opts.trail(p) : p.trail).join(" · "),
      href: p.href,
      collection: opts.collectionName(p),
      group: opts.group(p),
      image: p.cover && sourceFor(p.cover),
      photoAlt: first?.alt ?? p.name,
    };
  });
}
