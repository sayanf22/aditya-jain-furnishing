// Plain <a> links here (not next/link): these pages are pre-rendered HTML,
// so a normal page load is fast, and it keeps the client-side JavaScript
// that has to start up on a phone smaller.
//
// Section 02 · Main categories, in the agreed order. On desktop, hovering a
// card widens it, then its subcategories rise in one by one (see
// "Category cards" in globals.css). Each card has one name, one list and
// one button, so nothing is ever drawn twice on top of itself. On phones
// and tablets the cards sit in a swipe row with the subcategories shown:
// each card is 72% of a phone's width, so the next one peeks in at the
// right, and Previous / Next, one dot per card and a "1 / 6" count sit
// right under the row (RowControls). Without JavaScript the row still swipes.
import type { CSSProperties } from "react";
import type { Category } from "@/lib/content";
import { ArrowRightIcon } from "../icons";
import { LiveImg } from "../LivePhoto";
import { Words } from "../Words";
import { RowArrows } from "./RowArrows";
import { RowControls } from "./RowControls";

// How many cards fit one desktop row. Up to this many sit in the widening row (as designed);
// fewer are centred at the same card size; more become a slider with arrows.
const ROW = 6;

export function Categories({ categories }: { categories: Category[] }) {
  if (categories.length === 0) return null;
  const slider = categories.length > ROW;
  return (
    <section className="bg-ivory py-20 sm:py-28 lg:py-32" aria-labelledby="categories-title">
      <div className="shell">
        <div className="text-center">
          <h2 id="categories-title" className="section-title" data-words>
            <Words parts={["Browse", { accent: "by Category" }]} />
          </h2>
          {/* The client's own wording (section 3, "Browse by Category"). */}
          <p className="mx-auto mt-4 max-w-xl text-[0.98rem] leading-relaxed text-muted" data-reveal style={{ ["--reveal-delay" as string]: 2 }}>
            Upholstery, curtains and blinds, carpets and mats, wallpapers, cushions, and laces and borders.
          </p>
          <p className="mx-auto mt-3 max-w-xl text-[0.98rem] leading-relaxed text-muted" data-reveal style={{ ["--reveal-delay" as string]: 3 }}>
            For more designs, colours and furnishing options, visit our showroom in Kirti Nagar, New Delhi, and discover more in person.
          </p>
        </div>

        {/* Desktop: the gaps are padding inside each item, so the pointer is
            always over a card and the row never flickers between states. */}
        {/* Phones/tablets: a sideways swipe row. It scrolls sideways only
            (overflow-y hidden): before, it could also scroll a few pixels up
            and down, so the cards slid inside their row while the page was
            scrolled. Bottom padding leaves room for the card shadows; the
            negative margin keeps the spacing below the same. */}
        <div
          className={slider ? "" : "lg:mx-auto lg:w-[calc(var(--cat-n)/6*100%)]"}
          style={slider ? undefined : ({ "--cat-n": Math.min(categories.length, ROW) } as CSSProperties)}
        >
          <div
            id="cat-row"
            className={`cat-row no-scrollbar -mx-5 mt-12 -mb-6 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto overflow-y-hidden overscroll-x-contain px-5 pt-2 pb-10 sm:-mx-8 sm:mt-14 sm:scroll-px-8 sm:px-8 lg:-mx-2.5 lg:mt-16 lg:mb-0 lg:gap-0 lg:px-0 lg:pb-4 ${
              slider ? "cat-row--slider lg:scroll-px-0 lg:snap-x lg:snap-mandatory" : "lg:snap-none lg:overflow-visible"
            }`}
          >
            {categories.map((cat, i) => (
              <CategoryCard key={cat.id} category={cat} index={i} slider={slider} />
            ))}
          </div>
          <RowControls targetId="cat-row" label="Browse the collections" names={categories.map((c) => c.name)} />
        </div>
        {slider && <RowArrows targetId="cat-row" label="Browse the collections" />}
      </div>
    </section>
  );
}

function CategoryCard({ category, index, slider }: { category: Category; index: number; slider: boolean }) {
  const href = category.href;
  const subs = category.subcategories;

  return (
    <div data-index={index} className={`cat-item w-[72vw] max-w-[20rem] shrink-0 snap-start sm:w-[18rem] lg:max-w-none lg:px-2.5 ${slider ? "cat-item--slide lg:w-1/6" : "lg:w-auto"}`}>
      <article
        // Dark with no photo; stone behind a photo (".cat-card:has(...)" in globals.css), so the
        // colour follows the photo even when it changes after the build (lib/live-images.ts).
        className="cat-card relative isolate h-[26rem] overflow-hidden rounded-[1.4rem] bg-[#2e2e2e] shadow-[0_18px_40px_-30px_rgba(20,20,20,0.5)] lg:h-[30rem] xl:h-[32rem]"
        data-reveal
        style={{ ["--reveal-delay" as string]: index }}
      >
        {/* The photo keeps one width (wider than an open card) and stays
            centred, so widening the card reveals more of it instead of
            resizing it on every frame. Always in the markup (hidden when the
            card has no photo), so a saved photo can show at once. */}
        <LiveImg
          place={category.place}
          image={category.image}
          // Tablets: the card is 18rem x 26rem and a 4:5 photo covering it is 20.8rem wide, so 21rem.
          // Phones: the card's own width (72vw, at most 20rem), so a typical 390 px Android phone
          // (2.6-2.75x pixels) gets the 800 file instead of the 1200 one and the card in view is
          // drawn sooner on a slow line.
          sizes="(min-width: 1024px) 34rem, (min-width: 640px) 21rem, 72vw"
          alt=""
          // The first card is the one in view on a phone: it loads with the page; the rest wait.
          loading={index === 0 ? "eager" : "lazy"}
          decoding="async"
          className="cat-img absolute inset-y-0 left-1/2 -z-10 h-full w-full max-w-none object-cover lg:w-[34rem]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(12,12,12,0.8)_0%,rgba(12,12,12,0.32)_42%,rgba(12,12,12,0)_70%)]"
        />
        {/* Deeper shade behind the subcategories, fades in on hover. */}
        <div
          aria-hidden="true"
          className="cat-shade absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(12,12,12,0.55)_0%,rgba(12,12,12,0.25)_45%,rgba(12,12,12,0)_75%)]"
        />

        {/* Not positioned, so the name's link overlay covers the whole card. */}
        <div className="flex h-full flex-col items-start justify-end p-5 text-white sm:p-6 lg:p-5 xl:p-6">
          {/* Fixed width on desktop: the name wraps the same way whether the
              card is narrow or open, so it never jumps mid-animation. */}
          <h3 className="text-[1.25rem] leading-tight font-medium lg:max-w-[6.75rem] lg:text-[1.125rem] xl:max-w-[7.75rem] xl:text-[1.25rem]">
            <a href={href} draggable={false} className="after:absolute after:inset-0 after:content-['']">
              {category.name}
            </a>
          </h3>
          {subs.length > 0 && (
            <div className="cat-subs">
              <ul className="relative -mx-1.5 -mb-1.5 flex flex-wrap gap-2 px-1.5 pt-3 pb-1.5">
                {subs.map((s, i) => (
                  <li key={s.id} className="cat-chip" style={{ "--i": i } as CSSProperties}>
                    <a
                      href={s.href}
                      draggable={false}
                      className="block rounded-full border border-white/45 bg-black/20 px-3 py-1 text-[0.76rem] whitespace-nowrap transition-colors pointer-coarse:px-3.5 pointer-coarse:py-2 duration-300 hover:border-white hover:bg-white hover:text-ink"
                    >
                      {s.name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <span className="btn pointer-events-none mt-4 inline-flex items-center gap-2 rounded-lg bg-ivory px-3.5 py-2 text-[0.7rem] font-semibold tracking-[0.12em] text-ink uppercase">
            Explore
            <ArrowRightIcon className="btn-arrow h-3.5 w-3.5" />
          </span>
        </div>
      </article>
    </div>
  );
}
