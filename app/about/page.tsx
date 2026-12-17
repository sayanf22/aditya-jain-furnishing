// About Us (replaced the Gallery page on 13 Nov 2026). Pre-rendered at
// build time from D1. The copy uses only what the client has confirmed:
// the business name, the showroom address, the collections (named from the
// database, so they follow the dashboard), and that
// it serves homes and businesses (the B2C / B2B enquiry form). The client's
// own story (history, people) is still to come from them; it is not
// written here until they send it.
//
// Photos come from the dashboard's photo places (about.* in
// SITE_IMAGE_SLOTS), with the stand-ins until one is chosen. Plain <a> links: the target pages are
// pre-rendered HTML.
import type { Metadata } from "next";
import { PageHero } from "@/components/PageHero";
import { RevealImage } from "@/components/RevealImage";
import { SiteLink } from "@/components/SiteLink";
import { ArrowRightIcon, ArrowUpRightIcon, ChevronDownIcon, MapPinIcon, PhoneIcon, WhatsAppIcon } from "@/components/icons";
import { Words } from "@/components/Words";
import { enquiryMessage, mapsLink, phoneLink, whatsappLink } from "@/lib/contact";
import { collectionCount, contactFrom, getCategories, getSettings, getSitePhotos, namesInText, sentenceCase } from "@/lib/content";
import { pageMeta } from "@/lib/site";

export const dynamic = "force-static";

export async function generateMetadata(): Promise<Metadata> {
  const categories = await getCategories();
  return pageMeta(
    "/about",
    "About Us",
    `Delta Furnishings: fabrics and home furnishings in Kirti Nagar, New Delhi. ${sentenceCase(namesInText(categories))}, for homes, interior designers, architects, businesses and projects.`,
  );
}
const delay = (n: number) => ({ ["--reveal-delay" as string]: n });

// "Who we are": the client's own text (4 Dec 2026).
const WHO_WE_ARE = [
  "At Delta Furnishings, we bring decades of experience and a huge retail display space to cater to your furnishings requirements involving Fabrics for both Upholstery and Curtains, along with products like Cushions, Rugs, Mats and Wallpapers, hereby providing customised furnishings solutions with premium quality products at competitive prices.",
  "Having thorough understanding of design, fabric, patterns, current trends, and colour schemes we strive to help all our clients to create their unique style representation with a remarkable range of product selections for their custom requirements.",
  "From Import to Retail, we are committed to provide premium quality products at reasonable rates along with giving our clients exceptional service, timely deliveries, and quality products.",
  "Whether you are someone looking to customise furnishings for your property, an Interior Designer or Architect looking for something interesting for your next project, a Furniture Business owner looking to source premium quality Fabrics at reasonable rates along with good quality service, or an Upholstery Fabric business looking for wholesale requirements. We have got you covered here at Delta!",
  "Looking forward to seeing you at our showroom!",
];

// Wording from the client's copy document (section 1, "Who We Work With").
const WORK_WITH = {
  intro: "Furnishing solutions for homes, design professionals, businesses and projects.",
  groups: [
    { title: "Homeowners", text: "Furnishing fabrics, curtains and blinds, carpets, wallpapers, cushions and more to bring your home interiors together." },
    { title: "Interior Designers & Architects", text: "A range of furnishing fabrics, textures and materials to support your design concepts and bring your clients’ visions to life." },
    { title: "Furniture Manufacturers & Businesses", text: "Furnishing materials for furniture production, upholstery requirements and business needs, with options for different applications." },
    { title: "Wholesalers & Bulk Buyers", text: "Furnishing products for bulk purchasing and trade requirements, with ready stock available for most products. Availability may vary by design." },
    { title: "Residential & Commercial Projects", text: "Furnishing solutions for homes, offices, hospitality spaces and larger projects, tailored to different project requirements." },
  ],
} as const;

// Large-screen columns for the collection tiles (full class names, so
// Tailwind can find them). Six or more collections wrap onto a second row.
const GRID_COLUMNS = ["lg:grid-cols-1", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4", "lg:grid-cols-5"];

// Photo widths, so the browser takes the smallest file that fills the frame: the screen minus the
// shell padding (1.25 / 2 / 2.5rem a side; more on wider screens, so these never ask for less than
// shown), then columns and gaps. "Who we are" and the showroom share a row with the text from
// 1024px (0.9 : 1 and 1.15 : 1, gap 5rem, 7rem from 1280px). Collection tiles: 2 columns on phones
// (gap 0.75rem; an odd last tile spans both), 3 from 640px (gap 1rem), one per collection up to 5
// from 1024px (gap 1.25rem).
function tileSizes(count: number, spansRow: boolean) {
  const cols = Math.max(1, Math.min(count, 5));
  const phone = spansRow ? "calc(100vw - 2.5rem)" : "calc((100vw - 3.25rem) / 2)";
  return `(min-width: 1024px) calc((100vw - ${5 + (cols - 1) * 1.25}rem) / ${cols}), (min-width: 640px) calc((100vw - 6rem) / 3), ${phone}`;
}

export default async function AboutPage() {
  const [settings, categories, photos] = await Promise.all([getSettings(), getCategories(), getSitePhotos()]);
  const contact = contactFrom(settings);
  const whatsapp = whatsappLink(contact, enquiryMessage(contact));
  const tel = phoneLink(contact);

  return (
    <main>
      <PageHero
        id="about-title"
        label="About us"
        title={["Thoughtful Furnishings", { accent: "for beautiful spaces" }]}
        intro={`${contact.businessName} is a home furnishing showroom in Kirti Nagar, New Delhi.`}
        image={photos("about.hero").image}
        alt={photos("about.hero").alt ?? "A burgundy sofa with cushions and a throw in a lamp-lit living room"}
      />

      {/* Who we are */}
      <section className="py-20 sm:py-28 lg:py-36" aria-labelledby="who-title">
        <div className="shell grid items-center gap-12 lg:grid-cols-[0.9fr_1fr] lg:items-start lg:gap-20 xl:gap-28">
          {/* The text is long: on desktop the photo stays in view beside it. */}
          <RevealImage
            image={photos("about.story").image}
            place={photos("about.story").place}
            alt={photos("about.story").alt ?? "Fabric swatches being looked through"}
            sizes="(min-width: 1280px) calc(47.4vw - 6.1rem), (min-width: 1024px) calc(47.4vw - 4.7rem), (min-width: 640px) calc(100vw - 4rem), calc(100vw - 2.5rem)"
            className="aspect-[4/5] rounded-[1.75rem] lg:sticky lg:top-28 lg:rounded-[2.25rem]"
          />
          <div>
            <p className="section-label" data-reveal>
              Who we are
            </p>
            <h2 id="who-title" className="mt-4 text-[2rem] leading-[1.12] font-medium sm:text-[2.6rem] lg:text-[3rem]" data-words>
              <Words parts={[categories.length > 0 ? collectionCount(categories.length) : "Our collections", { accent: "under one roof" }]} />
            </h2>
            {/* Less to read at first: the client's opening paragraph, the rest of their text
                behind "Read more" (opens smoothly where supported), then their closing line. */}
            <div className="mt-6 max-w-xl text-[1.02rem] leading-relaxed text-ink-soft sm:text-[1.05rem]">
              <p data-reveal style={delay(2)}>
                {WHO_WE_ARE[0]}
              </p>
              <details className="about-more group mt-4" data-reveal style={delay(3)}>
                <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[0.8rem] font-semibold tracking-[0.1em] text-terracotta uppercase [&::-webkit-details-marker]:hidden">
                  <span className="link-line group-open:hidden">Read more</span>
                  <span className="link-line hidden group-open:inline">Show less</span>
                  <ChevronDownIcon className="h-4 w-4 transition-transform duration-300 group-open:rotate-180" />
                </summary>
                <div className="space-y-4 pt-4">
                  {WHO_WE_ARE.slice(1, -1).map((text, i) => (
                    <p key={i}>{text}</p>
                  ))}
                </div>
              </details>
              <p className="mt-5 font-medium text-ink" data-reveal style={delay(4)}>
                {WHO_WE_ARE[WHO_WE_ARE.length - 1]}
              </p>
            </div>
            <div className="mt-9 flex flex-wrap gap-3" data-reveal style={delay(4)}>
              <SiteLink
                href="/collection"
                className="btn inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[0.85rem] font-medium text-ivory hover:bg-terracotta"
              >
                Explore the collection
                <ArrowRightIcon className="btn-arrow h-4 w-4" />
              </SiteLink>
              <a
                href="#visit"
                className="btn inline-flex h-12 items-center gap-2 rounded-full border border-ink/15 px-6 text-[0.85rem] font-medium hover:border-ink hover:bg-ink hover:text-ivory"
              >
                Visit the showroom
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* The collections */}
      {categories.length > 0 && (
        <section className="pb-20 sm:pb-28 lg:pb-36" aria-labelledby="range-title">
          <div className="shell">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="section-label" data-reveal>
                  What you&apos;ll find
                </p>
                <h2 id="range-title" className="section-title mt-3" data-words>
                  <Words parts={["Our", { accent: "collections" }]} />
                </h2>
              </div>
              <SiteLink href="/collection" className="inline-flex items-center gap-1.5 text-[0.8rem] font-semibold tracking-[0.1em] text-terracotta uppercase" data-reveal style={delay(2)}>
                <span className="link-line">See everything</span>
                <ArrowRightIcon className="h-4 w-4" />
              </SiteLink>
            </div>

            <ul className={`mt-10 grid grid-cols-2 gap-3 sm:mt-12 sm:grid-cols-3 sm:gap-4 ${GRID_COLUMNS[Math.min(categories.length, 5)]} lg:gap-5`}>
              {categories.map((c, i) => (
                <li key={c.id} className={i === categories.length - 1 && categories.length % 2 === 1 ? "col-span-2 sm:col-span-1" : ""}>
                  <a href={c.href} className="about-tile group block">
                    <RevealImage
                      image={c.image}
                      place={c.place}
                      alt=""
                      sizes={tileSizes(categories.length, i === categories.length - 1 && categories.length % 2 === 1)}
                      className={`rounded-[1.25rem] lg:rounded-[1.5rem] ${i === categories.length - 1 && categories.length % 2 === 1 ? "aspect-[2/1] sm:aspect-[4/5]" : "aspect-[4/5]"}`}
                      delay={i}
                    />
                    <span className="about-tile-name mt-3.5 flex items-center justify-between gap-2 px-1" data-reveal style={delay(i + 1)}>
                      <span className="block text-[1.02rem] leading-snug font-medium transition-colors duration-300 group-hover:text-terracotta">{c.name}</span>
                      <ArrowRightIcon className="about-tile-arrow h-4 w-4 shrink-0 text-terracotta" />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Who we work with */}
      <section className="px-3 sm:px-5 lg:px-6" aria-labelledby="with-title">
        <div className="mx-auto max-w-[108rem] rounded-[2rem] bg-sand lg:rounded-[2.5rem]">
          <div className="shell py-16 sm:py-20 lg:py-28">
            <div className="max-w-2xl">
              <p className="section-label" data-reveal>
                Who we work with
              </p>
              <h2 id="with-title" className="section-title mt-3" data-words>
                <Words parts={["Who We", { accent: "Work With" }]} />
              </h2>
              <p className="mt-5 max-w-xl text-[1.02rem] leading-relaxed text-ink-soft" data-reveal style={delay(2)}>
                {WORK_WITH.intro}
              </p>
            </div>
            <ol className="mt-10 grid gap-4 sm:mt-12 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              {WORK_WITH.groups.map((g, i) => (
                <li key={g.title} data-reveal style={delay(Math.min(i + 1, 5))}>
                  <article className="about-card h-full rounded-[1.5rem] bg-ivory p-7 sm:p-9">
                    <p className="text-[0.8rem] font-semibold tracking-[0.2em] text-terracotta tabular-nums">{String(i + 1).padStart(2, "0")}</p>
                    <h3 className="mt-5 text-[1.35rem] leading-tight font-medium sm:text-[1.5rem]">{g.title}</h3>
                    <p className="mt-3 text-[1rem] leading-relaxed text-ink-soft">{g.text}</p>
                  </article>
                </li>
              ))}
            </ol>
            <div className="mt-10" data-reveal style={delay(3)}>
              <a
                href="/contact"
                className="btn inline-flex h-12 items-center gap-2 rounded-full bg-terracotta px-6 text-[0.85rem] font-medium text-white hover:bg-terracotta-dark"
              >
                Send an enquiry
                <ArrowRightIcon className="btn-arrow h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Visit the showroom */}
      <section id="visit" className="scroll-mt-24 py-20 sm:py-28 lg:py-36" aria-labelledby="visit-title">
        <div className="shell grid items-center gap-12 lg:grid-cols-[1.15fr_1fr] lg:gap-20 xl:gap-28">
          <RevealImage
            image={photos("about.showroom").image}
            place={photos("about.showroom").place}
            alt={photos("about.showroom").alt ?? "Inside a furnished room"}
            sizes="(min-width: 1280px) calc(53.5vw - 6.9rem), (min-width: 1024px) calc(53.5vw - 5.3rem), (min-width: 640px) calc(100vw - 4rem), calc(100vw - 2.5rem)"
            className="aspect-[4/3] rounded-[1.75rem] lg:order-2 lg:rounded-[2.25rem]"
          />
          <div>
            <p className="section-label" data-reveal>
              Visit us
            </p>
            <h2 id="visit-title" className="mt-4 text-[2rem] leading-[1.12] font-medium sm:text-[2.6rem] lg:text-[3rem]" data-words>
              <Words parts={["Come to", { accent: "the showroom" }]} />
            </h2>
            <address className="mt-7 flex gap-4 text-[1.02rem] leading-relaxed" data-reveal style={delay(2)}>
              <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-terracotta/10 text-terracotta">
                <MapPinIcon className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-semibold">{contact.legalName}</span>
                <span className="block text-ink-soft">{contact.addressLine1}</span>
                <span className="block text-ink-soft">{contact.addressLine2}</span>
              </span>
            </address>
            <div className="mt-9 flex flex-wrap gap-3" data-reveal style={delay(3)}>
              <a
                href={mapsLink()}
                target="_blank"
                rel="noopener"
                className="btn inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[0.85rem] font-medium text-ivory hover:bg-terracotta"
              >
                Get directions
                <ArrowUpRightIcon className="h-4 w-4" />
              </a>
              {tel && (
                <a href={tel} className="btn inline-flex h-12 items-center gap-2 rounded-full border border-ink/15 px-6 text-[0.85rem] font-medium hover:border-ink hover:bg-ink hover:text-ivory">
                  <PhoneIcon className="h-4 w-4" />
                  {contact.phoneDisplay ?? "Call"}
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Closing photo band */}
      <section className="px-3 pb-12 sm:px-5 sm:pb-16 lg:px-6 lg:pb-20" aria-labelledby="band-title">
        <div className="relative isolate mx-auto max-w-[108rem] overflow-hidden rounded-[2rem] text-white lg:rounded-[2.5rem]">
          <RevealImage
            image={photos("about.band").image}
            place={photos("about.band").place}
            alt={photos("about.band").alt ?? ""}
            sizes="100vw"
            className="absolute! inset-0 -z-10 h-full w-full"
            cover="var(--color-ivory)"
          />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgba(12,12,12,0.78)_0%,rgba(12,12,12,0.45)_50%,rgba(12,12,12,0.15)_100%)]" />
          <div className="shell flex min-h-[26rem] flex-col justify-center py-16 sm:min-h-[30rem] lg:min-h-[34rem]">
            <h2 id="band-title" className="on-photo max-w-xl text-balance text-[2rem] leading-[1.12] font-medium sm:text-[2.6rem] lg:text-[3rem]" data-words>
              <Words parts={["Ask about a fabric", { accent: "or a visit" }]} />
            </h2>
            <div className="mt-9 flex flex-wrap gap-3" data-reveal style={delay(3)}>
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener"
                  className="btn inline-flex h-12 items-center gap-2 rounded-full bg-terracotta px-6 text-[0.85rem] font-medium text-white hover:bg-terracotta-dark"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  Enquire
                </a>
              )}
              <a
                href="/contact"
                className="btn inline-flex h-12 items-center gap-2 rounded-full border border-white/40 px-6 text-[0.85rem] font-medium hover:border-white hover:bg-white hover:text-ink"
              >
                Contact page
                <ArrowRightIcon className="btn-arrow h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
