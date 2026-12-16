"use client";

// Section 03 · Interactive home décor: the client's room photo (11 Dec 2026), in which the
// curtains can be changed. Each curtain look is its own photo of the same room
// (public/demo/room/, made by scripts/room/generate-curtains.mjs and build-room.mjs): the looks
// differ only in the curtains, so a new look is wiped in from the top over the old one and
// nothing else in the room moves. Tapping the curtains (or their tap point) shows the next look;
// the panel beside the room lists the looks, and the visitor can enquire about the one shown.
// Other elements (sofa, rug, wallpaper) can be added the same way later.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { RoomElement } from "@/lib/content";
import { ArrowRightIcon, WhatsAppIcon } from "../../icons";
import { SiteLink } from "../../SiteLink";
import { Words } from "../../Words";

type Props = { room: RoomElement[]; whatsappBase: string | null };

// The curtain looks, in order. "peach" is the client's photo as it is.
const LOOKS = [
  { key: "peach", name: "Peach sheer" },
  { key: "sage", name: "Sage velvet" },
  { key: "charcoal", name: "Charcoal linen" },
] as const;
const WIDTHS = [640, 960, 1280];
const file = (key: string, w: number | "swatch") => `/demo/room/curtains-${key}-${w}.webp`;
const srcSet = (key: string) => WIDTHS.map((w) => `${file(key, w)} ${w}w`).join(", ");
// The room column: the page width less the shell padding on phones (the room runs to the edge of
// the beige box there), less the 22rem / 24rem panel and gaps from 1024 px. The photo is 1280 px.
const SIZES = "(min-width: 1280px) calc(100vw - 33rem), (min-width: 1024px) calc(100vw - 30rem), calc(100vw - 1.5rem)";

// The two curtain panels in the 1280 x 720 photo, as a share of its width and height
// (scripts/room/panels.mjs), and the tap point on the left panel.
const PANELS = [
  [442, 27, 556, 341],
  [727, 27, 840, 341],
].map(([x0, y0, x1, y1]) => ({ left: `${(x0 / 1280) * 100}%`, top: `${(y0 / 720) * 100}%`, width: `${((x1 - x0) / 1280) * 100}%`, height: `${((y1 - y0) / 720) * 100}%` }));
const SPOT = { left: `${(499 / 1280) * 100}%`, top: `${(190 / 720) * 100}%` };

export function RoomStudio({ room, whatsappBase }: Props) {
  // The curtains' collection from the database, so the link follows a rename.
  const curtains = room.find((e) => e.slug === "curtains");
  const categoryName = curtains?.categoryName ?? "Curtains & Blinds";
  const categoryHref = `/collection/${curtains?.categorySlug ?? "curtains-blinds"}`;

  const [look, setLook] = useState(0);
  // The look being covered by the new one, until the wipe ends.
  const [under, setUnder] = useState<number | null>(null);
  const [picked, setPicked] = useState(false);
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

  const show = (next: number) => {
    setPicked(true);
    if (next === look) return;
    setUnder(look);
    setLook(next);
  };
  const nextLook = () => show((look + 1) % LOOKS.length);

  const current = LOOKS[look];
  const enquire = whatsappBase
    ? `${whatsappBase}?text=${encodeURIComponent(`Hello, I'd like to know more about the "${current.name}" curtains from the interactive room on your website.`)}`
    : null;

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
            <p className="max-w-md text-[1.02rem] leading-relaxed text-ink-soft lg:text-right" data-reveal style={{ ["--reveal-delay" as string]: 1 }}>
              Tap the curtains or pick a fabric to see them change.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-center lg:gap-7 xl:grid-cols-[minmax(0,1fr)_24rem]">
            {/* The room: 16:9 on every screen; on phones it uses the full width of the beige box. */}
            <div className="-mx-3 sm:mx-0" data-reveal style={{ ["--reveal-delay" as string]: 1 }}>
              <div ref={frame} className={`room-frame relative aspect-[16/9] overflow-hidden rounded-[1.25rem] bg-stone select-none sm:rounded-[1.75rem] ${seen ? "room-in" : ""}`}>
                {LOOKS.map((l, i) => {
                  const top = i === look;
                  const visible = top || i === under;
                  return (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={l.key}
                      src={file(l.key, 1280)}
                      srcSet={srcSet(l.key)}
                      sizes={SIZES}
                      alt={top ? `A living room with ${l.name.toLowerCase()} curtains, a grey sofa, floral wallpaper and a wooden blind` : ""}
                      aria-hidden={!top}
                      width={1280}
                      height={720}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      data-look={l.key}
                      className={`room-photo ${top && under !== null ? "room-photo-in" : ""}`}
                      style={{ opacity: visible ? 1 : 0, zIndex: top ? 2 : visible ? 1 : 0 }}
                      onAnimationEnd={(e) => {
                        if (top && e.animationName === "room-curtains-down") setUnder(null);
                      }}
                    />
                  );
                })}

                {/* The curtain panels and their tap point: each shows the next look. */}
                {PANELS.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="room-curtain z-10"
                    // Outlined only while the new curtains wipe in, so the photo stays clean.
                    data-on={under !== null}
                    style={p}
                    onClick={nextLook}
                  />
                ))}
                <button
                  type="button"
                  onClick={nextLook}
                  aria-label={`Curtains: ${current.name}. Show the next fabric`}
                  data-spot="curtains"
                  className="room-spot z-20 flex h-11 w-11 items-center justify-center"
                  style={{ ...SPOT, ["--i" as string]: 0 } as CSSProperties}
                >
                  {!picked && <span aria-hidden="true" className="spot-ring absolute h-5 w-5 rounded-full bg-white/70 sm:h-6 sm:w-6" />}
                  <span aria-hidden="true" className={`relative flex h-5 w-5 items-center justify-center rounded-full shadow-[0_4px_14px_rgba(0,0,0,0.35)] transition-[transform,background-color] duration-300 sm:h-6 sm:w-6 ${picked ? "scale-110 bg-terracotta" : "bg-white hover:scale-110"}`}>
                    <span className={`block h-1.5 w-1.5 rounded-full transition-colors duration-300 sm:h-2 sm:w-2 ${picked ? "bg-white" : "bg-terracotta"}`} />
                  </span>
                </button>

                <p
                  className="room-hint pointer-events-none absolute top-4 left-4 z-20 rounded-full bg-ivory/95 px-4 py-2 text-[0.8rem] font-medium text-ink shadow-[0_6px_20px_-10px_rgba(0,0,0,0.4)]"
                  data-gone={picked ? "" : undefined}
                  aria-hidden={picked}
                >
                  Tap the curtains to change them
                </p>
              </div>
            </div>

            {/* The curtain fabrics */}
            <div data-reveal style={{ ["--reveal-delay" as string]: 2 }}>
              <p className="sr-only" aria-live="polite">
                {picked ? `Curtains: ${current.name}` : ""}
              </p>
              <div className="flex h-full flex-col rounded-[1.75rem] bg-ivory p-6 sm:p-7">
                <p className="section-label">{categoryName}</p>
                <h3 className="mt-1.5 text-[1.6rem] leading-tight font-medium sm:text-[1.75rem]">Curtains</h3>

                <p className="mt-6 text-[0.72rem] font-semibold tracking-[0.18em] text-ink-soft uppercase">Choose a fabric</p>
                <div role="radiogroup" aria-label="Choose a fabric" className="mt-3 grid grid-cols-3 gap-3">
                  {LOOKS.map((l, i) => {
                    const on = i === look;
                    return (
                      <button
                        key={l.key}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => show(i)}
                        data-look={l.key}
                        className="group flex flex-col items-center gap-2 text-center"
                      >
                        <span
                          className={`block rounded-full p-[3px] transition-[box-shadow,transform] duration-300 group-hover:scale-105 ${
                            on ? "shadow-[0_0_0_2px_var(--color-terracotta)]" : "shadow-[0_0_0_1px_rgba(20,20,20,0.15)]"
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={file(l.key, "swatch")} alt="" width={56} height={56} loading="lazy" decoding="async" className="block h-14 w-14 rounded-full object-cover" />
                        </span>
                        <span className={`text-[0.78rem] leading-tight ${on ? "font-semibold text-ink" : "text-muted"}`}>{l.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div key={current.key} className="look-panel-in mt-6 rounded-2xl bg-sand/70 px-4 py-3.5">
                  <p className="text-[0.72rem] font-semibold tracking-[0.14em] text-muted uppercase">In the room</p>
                  <p className="mt-0.5 text-[1rem] font-medium">{current.name} curtains</p>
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
                    href={categoryHref}
                    className="btn inline-flex h-12 items-center gap-2 rounded-full border border-ink/15 px-5 text-[0.85rem] font-medium hover:border-ink hover:bg-ink hover:text-ivory"
                  >
                    View {categoryName}
                    <ArrowRightIcon className="btn-arrow h-4 w-4" />
                  </SiteLink>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
