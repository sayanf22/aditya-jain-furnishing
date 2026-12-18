"use client";

// Section 03 · Interactive home décor: the client's room photo (11 Dec 2026), in which the curtains
// and the cushions can be changed.
// - Curtains: the first look is the photo as it is. Each other look is a transparent layer over
//   both panels (public/demo/room/curtains-*-layer-*, made by scripts/room/generate-curtains.mjs and
//   build-room.mjs), so the page loads one photo and a small layer per look, a new look wipes in
//   from the top over the old one and nothing else in the room moves.
// - Cushions: at each end of the sofa a printed cushion stands in front of a plain one. A look
//   re-covers the four together as the client's own photo of that design pairs them: a second
//   fabric behind the print, the print on all four, or the plain beige kept behind it. Each look is
//   a transparent layer over the four cushions
//   (public/demo/room/cushions-*, made by scripts/room/generate-cushions.mjs and build-cushions.py),
//   laid over whichever curtain photo is shown, so any curtains go with any cushions. The first look
//   is the photo as it is, so it has no layer.
// Tapping an item (or its tap point) shows its next look and opens it in the panel beside the room,
// which lists its looks; the visitor can enquire about the one shown.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { RoomElement } from "@/lib/content";
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, WhatsAppIcon } from "../../icons";
import { SiteLink } from "../../SiteLink";
import { Words } from "../../Words";

type Props = { room: RoomElement[]; whatsappBase: string | null };
type Slug = "curtains" | "cushions";
// `full` names the look in the panel and the enquiry when the short name is not enough; `layer`: the
// look is a layer over the photo (the client's own curtains and cushions are the photo itself).
type Look = { key: string; name: string; full?: string; layer?: boolean };

// The names only describe the picture until the client gives the fabrics' real names.
const CURTAINS: Look[] = [
  { key: "peach", name: "Peach sheer" },
  { key: "sage", name: "Sage velvet", layer: true },
  // From here on, the client's own curtain fabrics (image_genaration/png/Curtains fabric/).
  { key: "weave-beige", name: "Beige weave", full: "Beige textured weave", layer: true },
  { key: "weave-green", name: "Grey-green weave", full: "Grey-green fine weave", layer: true },
];
const CUSHIONS: Look[] = [
  { key: "mono", name: "Black and white print", full: "Black and white print and plain beige" },
  { key: "abstract", name: "Abstract print", full: "Abstract print and plain navy", layer: true },
  { key: "jacobean", name: "Jacobean print", full: "Jacobean print and plain navy", layer: true },
  { key: "floral", name: "Floral print", full: "Floral print and plain blue-grey", layer: true },
  // All four cushions in the one print, as in the client's photo of this design.
  { key: "kilim", name: "Kilim print", layer: true },
  { key: "lines", name: "Striped print", full: "Striped print and kilim print", layer: true },
  { key: "botanical", name: "Botanical print", full: "Botanical print and plain beige", layer: true },
];
// The items, in the panel's order, with their collection (used until the database names it).
const ELEMENTS: { slug: Slug; name: string; collection: [string, string]; looks: Look[]; cols: string }[] = [
  { slug: "curtains", name: "Curtains", collection: ["Curtains & Blinds", "curtains-blinds"], looks: CURTAINS, cols: "grid-cols-4" },
  { slug: "cushions", name: "Cushions", collection: ["Cushions", "cushions"], looks: CUSHIONS, cols: "grid-cols-4" },
];
const at = (slug: Slug) => ELEMENTS.findIndex((e) => e.slug === slug);

// The photo is the client's full-size photo, 1672 x 941 (17 Dec 2026); every file comes in these widths.
const PW = 1672;
const PH = 941;
const WIDTHS = [640, 960, 1280, 1672];
// The client's photo as it is (with its peach curtains) is the room; every other look is a layer over it.
const photoFile = (w: number) => `/demo/room/curtains-peach-${w}.webp`;
const photoSet = WIDTHS.map((w) => `${photoFile(w)} ${w}w`).join(", ");
// A box or point on the photo as a share of its width and height (the frame is the photo's 16:9).
const box = ([x0, y0, x1, y1]: number[], w = PW, h = PH) => ({
  left: `${(x0 / w) * 100}%`,
  top: `${(y0 / h) * 100}%`,
  width: `${((x1 - x0) / w) * 100}%`,
  height: `${((y1 - y0) / h) * 100}%`,
});
const point = (x: number, y: number, w = PW, h = PH) => ({ left: `${(x / w) * 100}%`, top: `${(y / h) * 100}%` });
// The room column: the page width less the shell padding on phones (the room runs to the edge of the
// beige box there), less the 22rem / 24rem panel and gaps from 1024 px. `share`: the part of the
// photo's width an image covers.
const sizes = (share = 1) =>
  [
    ["(min-width: 1280px) ", "100vw - 33rem"],
    ["(min-width: 1024px) ", "100vw - 30rem"],
    ["", "100vw - 1.5rem"],
  ]
    .map(([media, w]) => `${media}calc(${share === 1 ? w : `(${w}) * ${share.toFixed(4)}`})`)
    .join(", ");

// Curtains: the two panels, measured on the photo at 1280 x 720 (scripts/room/panels.mjs), and the
// tap point on the left panel.
const PANELS = [
  [442, 27, 556, 341],
  [727, 27, 840, 341],
].map((b) => box(b, 1280, 720));

// Each item's layers: the box on the photo every one of its layers covers (LAYER in
// scripts/room/build-room.mjs and build-cushions.py), their files, how long a new one takes to wipe
// in, and their stacking (the cushions sit in front of the curtains).
const LAYERS: Record<Slug, { box: number[]; file: (key: string, w: number) => string; wipe: string; z: number }> = {
  curtains: { box: [548, 16, 1126, 476], file: (key, w) => `/demo/room/curtains-${key}-layer-${w}.webp`, wipe: "1.1s", z: 1 },
  cushions: { box: [494, 440, 1174, 598], file: (key, w) => `/demo/room/cushions-${key}-${w}.webp`, wipe: "0.9s", z: 3 },
};
const layerW = (slug: Slug) => LAYERS[slug].box[2] - LAYERS[slug].box[0];
const layerSet = (slug: Slug, key: string) => WIDTHS.map((w) => `${LAYERS[slug].file(key, w)} ${Math.round((layerW(slug) * w) / PW)}w`).join(", ");

// Cushions: the two pairs as tap areas (bounding box and outline from the client's cutout, grown
// 5 px: .stock/room/cushion-taps.py), and the tap point in the middle of the right-hand printed cushion.
const PAIRS = [
  {
    ...box([507, 453, 761, 585]),
    clipPath:
      "polygon(0% 8.3%, 0.4% 22%, 3.5% 26.5%, 8.3% 47%, 12.6% 81.1%, 11.4% 88.6%, 12.6% 96.2%, 39.4% 91.7%, 42.9% 98.5%, 97.2% 93.2%, 99.6% 90.2%, 91.7% 59.1%, 87.4% 25%, 86.6% 6.1%, 85% 2.3%, 56.7% 6.8%, 55.1% 3%, 52% 2.3%, 44.9% 6.8%, 36.6% 6.1%, 30.3% 9.8%, 13.8% 7.6%, 13.4% 3%, 11% 0%, 7.5% 5.3%, 2.8% 4.5%)",
  },
  {
    ...box([916, 454, 1161, 585]),
    clipPath:
      "polygon(12.7% 5.3%, 12.2% 24.4%, 4.5% 74%, 0% 84.7%, 1.6% 92.4%, 51.4% 99.2%, 58.4% 98.5%, 60.4% 93.1%, 81.6% 96.9%, 88.2% 93.9%, 87.8% 81.7%, 92.2% 45%, 99.6% 16%, 99.6% 10.7%, 96.3% 4.6%, 72.2% 8.4%, 69% 3.1%, 55.5% 6.1%, 43.7% 0.8%, 39.2% 6.1%, 28.2% 5.3%, 15.9% 0%)",
  },
];
const SPOTS: Record<Slug, { left: string; top: string }> = {
  curtains: point(499, 190, 1280, 720),
  cushions: point(1002, 520),
};

export function RoomStudio({ room, whatsappBase }: Props) {
  // Each item's collection from the database, so the link follows a rename.
  const collection = (el: (typeof ELEMENTS)[number]) => {
    const row = room.find((e) => e.slug === el.slug);
    return { name: row?.categoryName ?? el.collection[0], href: `/collection/${row?.categorySlug ?? el.collection[1]}` };
  };

  const [look, setLook] = useState<Record<Slug, number>>({ curtains: 0, cushions: 0 });
  // The look being covered by the new one, until the wipe ends.
  const [under, setUnder] = useState<Record<Slug, number | null>>({ curtains: null, cushions: null });
  // The item open in the panel, and the way the panel last moved (0 until it first moves).
  const [active, setActive] = useState(0);
  const [dir, setDir] = useState(0);
  const [tried, setTried] = useState<Record<Slug, boolean>>({ curtains: false, cushions: false });
  const [said, setSaid] = useState("");
  const [seen, setSeen] = useState(false);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = frame.current;
    if (!el || !("IntersectionObserver" in window)) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const open = (i: number, way = Math.sign(i - active)) => {
    if (i === active) return;
    setDir(way || 1);
    setActive(i);
  };
  const show = (i: number, next: number) => {
    const el = ELEMENTS[i];
    open(i);
    setTried((t) => ({ ...t, [el.slug]: true }));
    setSaid(`${el.name}: ${el.looks[next].name}`);
    const now = look[el.slug];
    if (next === now) return;
    // With "reduce motion" there is no wipe, so nothing waits for one to end.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setUnder((u) => ({ ...u, [el.slug]: still ? null : now }));
    setLook((l) => ({ ...l, [el.slug]: next }));
  };
  const nextLook = (i: number) => show(i, (look[ELEMENTS[i].slug] + 1) % ELEMENTS[i].looks.length);
  const settle = (slug: Slug) => setUnder((u) => ({ ...u, [slug]: null }));
  const picked = tried.curtains || tried.cushions;
  const prev = (active + ELEMENTS.length - 1) % ELEMENTS.length;
  const next = (active + 1) % ELEMENTS.length;

  const curtain = CURTAINS[look.curtains];
  const cushion = CUSHIONS[look.cushions];
  const alt = `A living room with ${curtain.name.toLowerCase()} curtains, a grey sofa with ${(cushion.full ?? cushion.name).toLowerCase()} cushions, floral wallpaper and a wooden blind`;

  return (
    <section className="px-3 sm:px-5 lg:px-6" aria-labelledby="room-title">
      <div className="mx-auto max-w-[108rem] rounded-[2rem] bg-sand lg:rounded-[2.5rem]">
        <div className="shell py-16 sm:py-20 lg:py-24">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <div>
              <p className="section-label" data-reveal>
                Interactive home décor
              </p>
              <h2 id="room-title" className="section-title mt-3" data-words>
                <Words parts={["Try it in", { accent: "a room" }]} />
              </h2>
            </div>
            <p className="max-w-md text-[1.02rem] leading-relaxed text-balance text-ink-soft lg:text-right" data-reveal style={{ ["--reveal-delay" as string]: 1 }}>
              Tap the curtains or the cushions, or pick a fabric, to see them change.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-center lg:gap-7 xl:grid-cols-[minmax(0,1fr)_24rem]">
            {/* The room: 16:9 on every screen; on phones it uses the full width of the beige box. */}
            <div className="-mx-3 sm:mx-0" data-reveal style={{ ["--reveal-delay" as string]: 1 }}>
              <div ref={frame} className={`room-frame relative aspect-[16/9] overflow-hidden rounded-[1.25rem] bg-stone select-none sm:rounded-[1.75rem] ${seen ? "room-in" : ""}`}>
                {/* The client's photo as it is. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoFile(PW)}
                  srcSet={photoSet}
                  sizes={sizes()}
                  alt={alt}
                  width={PW}
                  height={PH}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="room-photo"
                />

                {/* Each item's layers, the curtains behind the cushions. A new look wipes in from the
                    top over the old one; going back to the client's own wipes the old layer away from the top. */}
                {ELEMENTS.flatMap((el) => {
                  const L = LAYERS[el.slug];
                  const w = layerW(el.slug);
                  const now = el.looks[look[el.slug]];
                  return el.looks.map((l, i) => {
                    if (!l.layer) return null;
                    const top = i === look[el.slug];
                    const old = i === under[el.slug];
                    const leaving = old && !now.layer;
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${el.slug}-${l.key}`}
                        src={L.file(l.key, PW)}
                        srcSet={layerSet(el.slug, l.key)}
                        sizes={sizes(w / PW)}
                        alt=""
                        aria-hidden="true"
                        width={w}
                        height={L.box[3] - L.box[1]}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        data-item={el.slug}
                        data-layer={l.key}
                        className={`room-layer ${top && under[el.slug] !== null ? "room-layer-in" : leaving ? "room-layer-out" : ""}`}
                        style={{ ...box(L.box), opacity: top || old ? 1 : 0, zIndex: top ? L.z + 1 : L.z, ["--wipe" as string]: L.wipe } as CSSProperties}
                        onAnimationEnd={(e) => {
                          if ((top && e.animationName === "room-layer-down") || (leaving && e.animationName === "room-layer-up")) settle(el.slug);
                        }}
                      />
                    );
                  });
                })}

                {/* Tap areas: the curtain panels and the two pairs of cushions; each shows that item's next look. */}
                {PANELS.map((p, i) => (
                  <button key={`curtains-${i}`} type="button" tabIndex={-1} aria-hidden="true" data-area="curtains" className="room-area z-10" style={p} onClick={() => nextLook(at("curtains"))} />
                ))}
                {PAIRS.map((p, i) => (
                  <button key={`cushions-${i}`} type="button" tabIndex={-1} aria-hidden="true" data-area="cushions" className="room-area z-10" style={p} onClick={() => nextLook(at("cushions"))} />
                ))}

                {/* Tap points */}
                {ELEMENTS.map((el, i) => {
                  const on = tried[el.slug] && active === i;
                  return (
                    <button
                      key={el.slug}
                      type="button"
                      onClick={() => nextLook(i)}
                      aria-label={`${el.name}: ${el.looks[look[el.slug]].name}. Show the next fabric`}
                      data-spot={el.slug}
                      className="room-spot z-20 flex h-11 w-11 items-center justify-center"
                      style={{ ...SPOTS[el.slug], ["--i" as string]: i } as CSSProperties}
                    >
                      {!tried[el.slug] && <span aria-hidden="true" className="spot-ring absolute h-5 w-5 rounded-full bg-white/70 sm:h-6 sm:w-6" style={{ animationDelay: `${i * 340}ms` }} />}
                      <span
                        aria-hidden="true"
                        className={`relative flex h-5 w-5 items-center justify-center rounded-full shadow-[0_4px_14px_rgba(0,0,0,0.35)] transition-[transform,background-color] duration-300 sm:h-6 sm:w-6 ${
                          on ? "scale-110 bg-terracotta" : "bg-white hover:scale-110"
                        }`}
                      >
                        <span className={`block h-1.5 w-1.5 rounded-full transition-colors duration-300 sm:h-2 sm:w-2 ${on ? "bg-white" : "bg-terracotta"}`} />
                      </span>
                    </button>
                  );
                })}

                <p
                  className="room-hint pointer-events-none absolute top-4 left-4 z-20 rounded-full bg-ivory/95 px-4 py-2 text-[0.8rem] font-medium text-ink shadow-[0_6px_20px_-10px_rgba(0,0,0,0.4)]"
                  data-gone={picked ? "" : undefined}
                  aria-hidden={picked}
                >
                  Tap the curtains or the cushions to change them
                </p>
              </div>
            </div>

            {/* The item open in the panel and its looks. Both items' contents share one grid cell, so the
                panel keeps the taller one's height and nothing below it moves when the item changes. */}
            <div data-reveal style={{ ["--reveal-delay" as string]: 2 }}>
              <p className="sr-only" aria-live="polite">
                {said}
              </p>
              <div className="flex h-full flex-col rounded-[1.75rem] bg-ivory p-6 sm:p-7">
                {/* The item's name, and arrows to the other items (they stay put while the looks below slide in). */}
                <p key={`label-${active}`} className={`section-label ${dir ? "look-panel-in" : ""}`}>
                  {collection(ELEMENTS[active]).name}
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-3">
                  <h3 key={`title-${active}`} className={`text-[1.6rem] leading-tight font-medium sm:text-[1.75rem] ${dir ? "look-panel-in" : ""}`}>
                    {ELEMENTS[active].name}
                  </h3>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => open(prev, -1)}
                      aria-label={`Previous item: ${ELEMENTS[prev].name}`}
                      className="btn flex h-9 w-9 items-center justify-center rounded-full border border-ink/12 hover:border-ink"
                    >
                      <ChevronLeftIcon className="h-4 w-4" />
                    </button>
                    <span className="w-9 text-center text-[0.72rem] font-semibold text-muted tabular-nums" aria-hidden="true">
                      {active + 1}/{ELEMENTS.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => open(next, 1)}
                      aria-label={`Next item: ${ELEMENTS[next].name}`}
                      className="btn flex h-9 w-9 items-center justify-center rounded-full border border-ink/12 hover:border-ink"
                    >
                      <ChevronRightIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid flex-1">
                  {ELEMENTS.map((el, i) => {
                    const on = i === active;
                    const current = el.looks[look[el.slug]];
                    const full = current.full ?? current.name;
                    const col = collection(el);
                    const enquire = whatsappBase
                      ? `${whatsappBase}?text=${encodeURIComponent(`Hello, I'd like to know more about the "${full}" ${el.name.toLowerCase()} from the interactive room on your website.`)}`
                      : null;
                    return (
                      <div
                        key={el.slug}
                        data-element={el.slug}
                        inert={!on}
                        className={`flex flex-col [grid-area:1/1] ${on ? (dir ? "look-slide-in" : "") : "invisible"}`}
                        style={on && dir ? ({ ["--dx" as string]: `${dir * 24}px` } as CSSProperties) : undefined}
                      >
                        <p id={`room-pick-${el.slug}`} className="mt-6 text-[0.72rem] font-semibold tracking-[0.18em] text-ink-soft uppercase">
                          Choose a fabric
                        </p>
                        <div role="radiogroup" aria-labelledby={`room-pick-${el.slug}`} className={`mt-3 grid ${el.cols} gap-3`}>
                          {el.looks.map((l, j) => {
                            const sel = j === look[el.slug];
                            return (
                              // The swatch alone, with no name under it (the client's choice, 18 Dec 2026); the name
                              // is in the "In the room" box and read out by screen readers.
                              <button
                                key={l.key}
                                type="button"
                                role="radio"
                                aria-checked={sel}
                                aria-label={l.full ?? l.name}
                                onClick={() => show(i, j)}
                                data-look={l.key}
                                className="group flex justify-center"
                              >
                                <span
                                  className={`block min-w-0 rounded-full p-[3px] transition-[box-shadow,transform] duration-300 group-hover:scale-105 ${
                                    sel ? "shadow-[0_0_0_2px_var(--color-terracotta)]" : "shadow-[0_0_0_1px_rgba(20,20,20,0.15)]"
                                  }`}
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={`/demo/room/${el.slug}-${l.key}-swatch.webp`} alt="" width={56} height={56} loading="lazy" decoding="async" className="block aspect-square h-auto w-14 max-w-full rounded-full object-cover" />
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div key={current.key} className="look-panel-in mt-6 rounded-2xl bg-sand/70 px-4 py-3.5">
                          <p className="text-[0.72rem] font-semibold tracking-[0.14em] text-muted uppercase">In the room</p>
                          <p className="mt-0.5 text-[1rem] font-medium">
                            {full} {el.name.toLowerCase()}
                          </p>
                        </div>

                        <div className="mt-auto flex flex-wrap gap-3 pt-7">
                          {enquire && (
                            <a
                              href={enquire}
                              target="_blank"
                              rel="noopener"
                              className="btn inline-flex h-12 items-center gap-2 rounded-full bg-terracotta px-6 text-[0.85rem] font-medium text-white hover:bg-terracotta-dark"
                            >
                              <WhatsAppIcon className="h-4 w-4" />
                              Enquire
                            </a>
                          )}
                          <SiteLink
                            href={col.href}
                            className="btn inline-flex h-12 items-center gap-2 rounded-full border border-ink/15 px-5 text-[0.85rem] font-medium hover:border-ink hover:bg-ink hover:text-ivory"
                          >
                            View {col.name}
                            <ArrowRightIcon className="btn-arrow h-4 w-4" />
                          </SiteLink>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
