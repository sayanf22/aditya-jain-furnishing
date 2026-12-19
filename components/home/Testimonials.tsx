// Section 04 · Reviews, between the interactive room and the enquiry panel (the client asked for it,
// 19 Dec 2026). Customer reviews from the showroom's Google listing, as the owner copies them into the
// dashboard (Site > Reviews: name, the stars given and the words written), and a "Rate us on Google"
// button that opens Google's review box for the listing. At most 3 show, the first 3 in the dashboard's
// order (the client: "only add 3 reviews, don't make it clutter"): the first large, the other two beside
// it. With no reviews added only the invitation to rate shows: nothing here claims a rating or a count.
import { GOOGLE_LISTING_URL, GOOGLE_REVIEW_URL } from "@/lib/contact";
import type { Testimonial } from "@/lib/content";
import { ArrowUpRightIcon } from "../icons";
import { Words } from "../Words";

const SHOWN = 3;

function StarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={className} fill="currentColor">
      <path d="M10 1.6l2.47 5.18 5.68.73-4.16 3.94 1.05 5.63L10 14.33l-5.04 2.75 1.05-5.63L1.85 7.51l5.68-.73L10 1.6z" />
    </svg>
  );
}

/** The stars the customer gave on Google, out of five. */
function Stars({ rating, size }: { rating: number; size: string }) {
  return (
    <p className="flex items-center gap-0.5" role="img" aria-label={`Rated ${rating} out of 5 on Google`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} className={`${size} ${n <= rating ? "text-[#f4b400]" : "text-stone"}`} />
      ))}
    </p>
  );
}

// Below 1024 px every card is the same: the same width, the height of the tallest (the row stretches
// them) and the same type. `big` (the first review) is larger from 1024 px only.
function Review({ t, big }: { t: Testimonial; big?: boolean }) {
  return (
    <figure
      className={`flex h-full flex-col rounded-[1.75rem] border border-ink/[0.06] bg-white p-6 shadow-[0_24px_48px_-38px_rgba(20,20,20,0.45)] sm:p-7 ${big ? "lg:p-11" : ""}`}
    >
      {t.rating ? <Stars rating={t.rating} size={big ? "h-4 w-4 lg:h-5 lg:w-5" : "h-4 w-4"} /> : null}
      <blockquote
        className={`flex-1 text-[1rem] leading-relaxed text-pretty text-ink-soft ${t.rating ? (big ? "mt-4 lg:mt-6" : "mt-4") : ""} ${
          big ? "lg:text-[1.4rem] lg:leading-[1.65] lg:text-ink" : ""
        }`}
      >
        {t.text}
      </blockquote>
      <figcaption className={`mt-6 flex items-center gap-3 ${big ? "lg:mt-8" : ""}`}>
        <span
          aria-hidden="true"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sand text-[0.85rem] font-semibold text-terracotta uppercase ${big ? "lg:h-11 lg:w-11 lg:text-[1rem]" : ""}`}
        >
          {t.name.trim().charAt(0)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[0.95rem] font-medium">{t.name}</span>
          <span className="block text-[0.78rem] text-muted">Google review</span>
        </span>
      </figcaption>
    </figure>
  );
}

export function Testimonials({ items }: { items: Testimonial[] }) {
  const shown = items.slice(0, SHOWN);
  const [first, ...rest] = shown;
  return (
    <section id="reviews" className="pt-16 pb-6 sm:pt-20 sm:pb-8 lg:pt-24" aria-labelledby="reviews-title">
      <div className="shell">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
          <div>
            <p className="section-label" data-reveal>
              Reviews
            </p>
            <h2 id="reviews-title" className="section-title mt-3" data-words>
              <Words parts={["What our", { accent: "customers say" }]} />
            </h2>
            <p className="mt-4 max-w-md text-[1.02rem] leading-relaxed text-balance text-ink-soft" data-reveal style={{ ["--reveal-delay" as string]: 1 }}>
              {shown.length > 0 ? "From our reviews on Google. Visited the showroom? We would love to hear how it went." : "Visited the showroom? We would love to hear how it went."}
            </p>
          </div>
          {/* Phones: two full-width buttons, one above the other; from 640 px side by side. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center" data-reveal style={{ ["--reveal-delay" as string]: 2 }}>
            <a
              href={GOOGLE_REVIEW_URL}
              target="_blank"
              rel="noopener"
              className="btn inline-flex h-12 items-center justify-center gap-2 rounded-full bg-terracotta px-6 text-[0.85rem] font-medium text-white hover:bg-terracotta-dark"
            >
              <StarIcon className="h-4 w-4" />
              Rate us on Google
            </a>
            <a
              href={GOOGLE_LISTING_URL}
              target="_blank"
              rel="noopener"
              className="btn inline-flex h-12 items-center justify-center gap-2 rounded-full border border-ink/15 px-5 text-[0.85rem] font-medium hover:border-ink hover:bg-ink hover:text-ivory"
            >
              See all on Google
              <ArrowUpRightIcon className="h-4 w-4" />
            </a>
          </div>
        </div>

        {first && (
          // Below 1024 px: one row of equal cards, swiped sideways, each snapping to the start, with the
          // edge of the next one showing. From 1024 px: the first review large on the left and the other
          // two stacked on its right. The list rises into view as one, so the next card's edge shows.
          <ul
            aria-label="Customer reviews"
            className={`no-scrollbar -mx-5 mt-10 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:scroll-px-8 sm:gap-5 sm:px-8 lg:mx-0 lg:mt-12 lg:grid lg:gap-6 lg:overflow-visible lg:px-0 lg:pb-0 ${
              rest.length > 0 ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" : ""
            } ${rest.length > 1 ? "lg:grid-rows-2" : ""}`}
            data-reveal
            style={{ ["--reveal-delay" as string]: 2 }}
          >
            {shown.map((t, i) => (
              <li key={t.id} className={`w-[82vw] max-w-[22rem] shrink-0 snap-start lg:w-auto lg:max-w-none ${i === 0 && rest.length > 1 ? "lg:row-span-2" : ""}`}>
                <Review t={t} big={i === 0} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
