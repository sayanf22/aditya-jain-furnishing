"use client";

// Section 03 · Interactive home décor: the client's room photo (11 Dec 2026, full size 17 Dec 2026),
// in which the curtains, cushions, sofa, ottoman, rug and wallpaper can each change.
// - The page shows the photo as it is. Every look other than an item's own is a transparent layer
//   over a fixed box around that item (public/demo/room/<item>/<key>-<w>.webp, made by
//   scripts/room/build-layers.py), and each item's looks are listed in looks/<item>.ts. An item with
//   no look but its own is left out of the panel and has no tap area.
// - The photo is split once into objects in depth order (scripts/room/stack.py -> layers.json): floor,
//   wall, back (skirting, window), rug, curtains, sofa, cushions, ottoman, front (rod, plants, lamp,
//   side tables, sofa legs, tray). Where two objects meet there is a 2 px band. Each object has an
//   "edge" layer at its own look (public/demo/room/edges/<id>-<w>.webp): the back's colour where it
//   is behind, the front's colour at its coverage where it is in front.
// - Composition: the photo; then per object in depth order its look layer if it is an item showing
//   a new look, else its edge layer if any item shows a new look, else nothing. So any looks go
//   together with no halo or fringe of the old surroundings, and with every item at its own look the
//   edge layers rebuild the photo exactly (they are hidden then).
// - Nothing but the photo loads with the page. The first touch, click, key or focus in the room or
//   the panel (or the mouse entering the room) loads the edge layers and the next look of the item
//   touched; a picked look changes once its layer (and the first time the edge layers) has loaded
//   and decoded, then the item's following look loads. Swatches load for the panels opened.
// Tapping an item (or its tap point) shows its next look and opens it in the panel beside the room,
// which lists its looks; the visitor can enquire about the one shown.
import { useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import type { RoomElement } from "@/lib/content";
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, WhatsAppIcon } from "../../icons";
import { SiteLink } from "../../SiteLink";
import { Words } from "../../Words";
import layers from "./layers.json";
import * as curtains from "./looks/curtains";
import * as cushions from "./looks/cushions";
import * as ottoman from "./looks/ottoman";
import * as rug from "./looks/rug";
import * as sofa from "./looks/sofa";
import * as wall from "./looks/wall";

type Props = { room: RoomElement[]; whatsappBase: string | null };
type Slug = "curtains" | "cushions" | "sofa" | "ottoman" | "rug" | "wall";
// `full` names the look in the panel and the enquiry when the short name is not enough. The first
// look of every item is the client's own (the photo itself, no layer).
type Look = { key: string; name: string; full?: string };
type Item = { name: string; pick: string; collection: [string, string] | null; wipe: string };
type Box = number[];
type Obj = { id: string; kind: string; z: number; edge: Box | null; box?: Box; taps?: { box: Box; clipPath: string }[] };

const STACK = layers as unknown as { photo: number[]; widths: number[]; objects: Obj[] };
// The photo is the client's full-size photo, 1672 x 941; every file comes in these widths.
const [PW, PH] = STACK.photo;
const WIDTHS = STACK.widths;
const object = (id: string) => {
  const o = STACK.objects.find((x) => x.id === id);
  if (!o) throw new Error(`layers.json has no ${id}`);
  return o;
};

// Every item, in the panel's order, with its depth (z), the box all its layers cover and its tap areas.
const MODULES: [Slug, { ITEM: Item; LOOKS: Look[] }][] = [
  ["curtains", curtains],
  ["cushions", cushions],
  ["sofa", sofa],
  ["ottoman", ottoman],
  ["rug", rug],
  ["wall", wall],
];
const SLUGS = MODULES.map(([slug]) => slug);
const ALL = MODULES.map(([slug, m]) => {
  const o = object(slug);
  return { slug, ...m.ITEM, looks: m.LOOKS, z: o.z, box: o.box ?? [0, 0, PW, PH], taps: o.taps ?? [] };
});
type El = (typeof ALL)[number];
const LOOKS_OF = Object.fromEntries(ALL.map((e) => [e.slug, e.looks])) as Record<Slug, Look[]>;
// The items in the panel: those with a look besides their own.
const ELEMENTS = ALL.filter((e) => e.looks.length > 1);
const at = (slug: Slug) => ELEMENTS.findIndex((e) => e.slug === slug);
// The objects with an edge layer, in depth order.
const EDGES = STACK.objects.filter((o): o is Obj & { edge: Box } => !!o.edge);
const each = <T,>(v: T) => Object.fromEntries(SLUGS.map((s) => [s, v])) as Record<Slug, T>;
const isSlug = (id: string): id is Slug => (SLUGS as string[]).includes(id);

// The client's photo as it is (with its peach curtains) is the room; every other look is a layer over it.
const photoFile = (w: number) => `/demo/room/curtains-peach-${w}.webp`;
const photoSet = WIDTHS.map((w) => `${photoFile(w)} ${w}w`).join(", ");
// A file asked for again after it failed carries ?r=<attempt>, so a failed answer kept by the browser or a
// server's file list is never reused (the file itself is the same).
const bust = (url: string, attempt: number) => (attempt > 0 ? `${url}?r=${attempt}` : url);
const layerFile = (slug: Slug, key: string, w: number) => `/demo/room/${slug}/${key}-${w}.webp`;
const swatchFile = (slug: Slug, key: string) => `/demo/room/${slug}/${key}-swatch.webp`;
const edgeFile = (id: string, w: number) => `/demo/room/edges/${id}-${w}.webp`;
// Each width of a layer is its box scaled as the photo is.
const setOf = (file: (w: number) => string, b: Box) => WIDTHS.map((w) => `${file(w)} ${Math.round(((b[2] - b[0]) * w) / PW)}w`).join(", ");
// A box or point on the photo as a share of its width and height (the frame is the photo's 16:9).
const box = ([x0, y0, x1, y1]: Box) => ({
  left: `${(x0 / PW) * 100}%`,
  top: `${(y0 / PH) * 100}%`,
  width: `${((x1 - x0) / PW) * 100}%`,
  height: `${((y1 - y0) / PH) * 100}%`,
});
const point = ([x, y]: number[]) => ({ left: `${(x / PW) * 100}%`, top: `${(y / PH) * 100}%` });
// Phones (below 640 px) show the room zoomed in: the frame is 4:3 instead of 16:9 and the photo fills
// its height, centred, so about an eighth of the photo is cut off on each side (the client's choice,
// 19 Dec 2026: "a little zoom and big, if the image gets a little cut off it's okay"). `.room-stage` in
// globals.css; every tap point stays inside the part that shows.
const PHONE_ZOOM = PW / PH / (4 / 3);
// The room column: the page width less the shell padding on phones (the room runs to the edge of the
// beige box there, and the photo is PHONE_ZOOM times as wide), less the 22rem / 24rem panel and gaps
// from 1024 px; from 640 px the frame is the photo's 16:9. `share`: the part of the photo's width an
// image covers.
const sizes = (share = 1) =>
  [
    ["(min-width: 1280px) ", "100vw - 33rem", 1],
    ["(min-width: 1024px) ", "100vw - 30rem", 1],
    ["(min-width: 640px) ", "100vw - 1.5rem", 1],
    ["", "100vw - 1.5rem", PHONE_ZOOM],
  ]
    .map(([media, w, zoom]) => {
      const k = (zoom as number) * share;
      return `${media}calc(${Math.abs(k - 1) < 1e-4 ? w : `(${w}) * ${k.toFixed(4)}`})`;
    })
    .join(", ");

// Tap points, in photo px: each on its item, clear of the others and of the plant and lamp, and with its
// 44 px tap area inside the part of the photo a phone shows (x about 290 to 1380 at 360 px).
const SPOTS: Record<Slug, number[]> = {
  curtains: [652, 248],
  cushions: [1002, 520],
  // The left arm's front: on a phone the dot's 44 px tap area covers about 75 photo px round it, and on the
  // left seat (575, 615) it took a finger on the left printed cushion.
  sofa: [474, 654],
  ottoman: [830, 790],
  rug: [1300, 850],
  wall: [1330, 230],
};

// The words for the listed items: "the curtains or the cushions", "the curtains, the cushions or the sofa".
const NAMES = ELEMENTS.map((e) => `the ${e.name.toLowerCase()}`);
const LIST = NAMES.length > 1 ? `${NAMES.slice(0, -1).join(", ")} or ${NAMES[NAMES.length - 1]}` : (NAMES[0] ?? "");
const PICK = ELEMENTS.every((e) => e.pick === "Choose a fabric") ? "a fabric" : "a look";
// What the next look of an item is called on its tap point ("fabric", "rug", "wallpaper").
const noun = (el: El) => el.pick.replace(/^Choose an? /, "");
// "a grey textured sofa", "peach sheer curtains", "peach floral wallpaper".
const SINGLE: Slug[] = ["sofa", "ottoman", "rug"];
const describe = (el: El, l: Look) => {
  const name = (l.full ?? l.name).toLowerCase();
  const article = SINGLE.includes(el.slug) ? (/^[aeiou]/.test(name) ? "an " : "a ") : "";
  return `${article}${name} ${el.name.toLowerCase()}`;
};

// Which looks are drawn, which are on their way, and which files are on the page.
// - look: the look drawn for each item; under: the look being covered by it, until the wipe ends.
// - pending: the look picked, shown once its layer (and the edge layers) has loaded and decoded.
// - mounted: "<slug>:<key>" layers and "edges" (every edge layer) on the page; ready: loaded and
//   decoded ("<slug>:<key>", "edge:<id>").
// - retry: how many times a file failed to load and was asked for again (its <img> is remade each time).
// - forced: a pick that has waited too long is shown anyway (its layer fills in as it arrives), so a
//   slow or failed file can never leave a tap without an answer.
type State = {
  look: Record<Slug, number>;
  under: Record<Slug, number | null>;
  pending: Record<Slug, number | null>;
  mounted: string[];
  ready: string[];
  retry: Record<string, number>;
  forced: Record<Slug, boolean>;
  still: boolean;
};
type Action =
  | { type: "touch"; slug: Slug; look?: number }
  | { type: "pick"; slug: Slug; look: number; still: boolean }
  | { type: "ready"; id: string }
  | { type: "retry"; id: string }
  | { type: "force"; slug: Slug; look: number }
  | { type: "settle"; slug: Slug };
// A file that fails to load is asked for again this many times, then counted as ready (nothing to wait for).
const RETRIES = 3;
// A tap waits this long for its files before the look is shown anyway.
const WAIT_MS = 5000;
const layerId = (slug: Slug, j: number) => `${slug}:${LOOKS_OF[slug][j].key}`;
const add = (list: string[], ids: string[]) => {
  const extra = ids.filter((id, i) => !list.includes(id) && ids.indexOf(id) === i);
  return extra.length ? [...list, ...extra] : list;
};
// The layers to load for a look: none for the client's own.
const need = (slug: Slug, j: number) => (j === 0 ? [] : [layerId(slug, j)]);
const chosen = (s: State, slug: Slug) => s.pending[slug] ?? s.look[slug];
const following = (s: State, slug: Slug) => (chosen(s, slug) + 1) % LOOKS_OF[slug].length;

// Shows every picked look whose files are ready; the latest pick wins.
function resolve(s: State): State {
  const edgesReady = EDGES.every((o) => s.ready.includes(`edge:${o.id}`));
  let out = s;
  for (const slug of SLUGS) {
    const p = out.pending[slug];
    if (p === null) continue;
    const now = out.look[slug];
    if (p !== now && !out.forced[slug] && (!edgesReady || (p !== 0 && !out.ready.includes(layerId(slug, p))))) continue;
    const after = (p + 1) % LOOKS_OF[slug].length;
    out = {
      ...out,
      pending: { ...out.pending, [slug]: null },
      forced: { ...out.forced, [slug]: false },
      ...(p === now
        ? {}
        : {
            // With "reduce motion" there is no wipe, so nothing waits for one to end.
            look: { ...out.look, [slug]: p },
            under: { ...out.under, [slug]: out.still ? null : now },
            mounted: add(out.mounted, need(slug, after)),
          }),
    };
  }
  return out;
}
function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "touch": {
      const mounted = add(s.mounted, ["edges", ...need(a.slug, a.look ?? following(s, a.slug))]);
      return mounted === s.mounted ? s : { ...s, mounted };
    }
    case "pick":
      return resolve({ ...s, still: a.still, pending: { ...s.pending, [a.slug]: a.look }, mounted: add(s.mounted, ["edges", ...need(a.slug, a.look)]) });
    case "ready":
      return s.ready.includes(a.id) ? s : resolve({ ...s, ready: [...s.ready, a.id] });
    case "retry":
      return { ...s, retry: { ...s.retry, [a.id]: (s.retry[a.id] ?? 0) + 1 } };
    case "force":
      // Only the pick that is still waiting; a newer pick of the same item has its own timer.
      return s.pending[a.slug] === a.look ? resolve({ ...s, forced: { ...s.forced, [a.slug]: true } }) : s;
    case "settle":
      return s.under[a.slug] === null ? s : { ...s, under: { ...s.under, [a.slug]: null } };
  }
}
const START: State = { look: each(0), under: each(null), pending: each(null), mounted: [], ready: [], retry: {}, forced: each(false), still: false };

export function RoomStudio({ room, whatsappBase }: Props) {
  // Each item's collection from the database, so the link follows a rename; else the module's; else none.
  const collection = (el: El) => {
    const row = room.find((e) => e.slug === el.slug);
    const name = row?.categoryName ?? el.collection?.[0];
    const slug = row?.categorySlug ?? el.collection?.[1];
    return name && slug ? { name, href: `/collection/${slug}` } : null;
  };

  const [s, dispatch] = useReducer(reducer, START);
  // The item open in the panel, and the way the panel last moved (0 until it first moves).
  const [active, setActive] = useState(0);
  const [dir, setDir] = useState(0);
  // The items whose panel has been open (their swatches load).
  const [opened, setOpened] = useState<Slug[]>(ELEMENTS.slice(0, 1).map((e) => e.slug));
  const [tried, setTried] = useState<Record<Slug, boolean>>(each(false));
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
    setOpened((o) => (o.includes(ELEMENTS[i].slug) ? o : [...o, ELEMENTS[i].slug]));
    if (i === active) return;
    setDir(way || 1);
    setActive(i);
  };
  const show = (i: number, next: number) => {
    const el = ELEMENTS[i];
    open(i);
    setTried((t) => ({ ...t, [el.slug]: true }));
    setSaid(`${el.name}: ${el.looks[next].full ?? el.looks[next].name}`);
    dispatch({ type: "pick", slug: el.slug, look: next, still: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
  };
  const nextLook = (i: number) => show(i, following(s, ELEMENTS[i].slug));
  // A first contact with the room or the panel starts loading what a tap would show.
  const touch = (slug: Slug, look?: number) => dispatch({ type: "touch", slug, look });
  const touchAt = (target: EventTarget) => {
    const t = target instanceof Element ? (target.closest("[data-area],[data-spot]") as HTMLElement | null) : null;
    const slug = t?.dataset.area ?? t?.dataset.spot;
    touch(slug && isSlug(slug) ? slug : ELEMENTS[active].slug);
  };
  const loaded = (img: HTMLImageElement, id: string) => {
    img
      .decode()
      .catch(() => undefined)
      .then(() => dispatch({ type: "ready", id }));
  };
  // A file that failed (a dropped connection on a phone): ask again, a little later each time; after
  // RETRIES it is counted as ready so a missing file never blocks a tap.
  const failed = (id: string) => {
    const n = s.retry[id] ?? 0;
    if (n >= RETRIES) dispatch({ type: "ready", id });
    else window.setTimeout(() => dispatch({ type: "retry", id }), 500 * (n + 1));
  };
  // A swatch that fails to load is asked for again (a little later each time, three times), so a dropped
  // connection never leaves an empty circle in the list.
  const retrySwatch = (img: HTMLImageElement) => {
    const n = Number(img.dataset.retry ?? 0);
    if (n >= RETRIES) return;
    img.dataset.retry = String(n + 1);
    const plain = img.src.split("?")[0];
    window.setTimeout(() => {
      img.src = bust(plain, n + 1);
    }, 700 * (n + 1));
  };
  // A pick that is still waiting for its files after WAIT_MS is shown anyway.
  useEffect(() => {
    const timers = SLUGS.filter((k) => s.pending[k] !== null).map((k) => {
      const look = s.pending[k] as number;
      return window.setTimeout(() => dispatch({ type: "force", slug: k, look }), WAIT_MS);
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [s.pending]);
  // Once the room has been in view for a moment, load what the first tap needs (the edge layers and the
  // next look of the first item), so a tap answers at once instead of starting its downloads. Later
  // than the first scroll-in, so it never competes with the page's own loading.
  useEffect(() => {
    if (!seen) return;
    const t = window.setTimeout(() => dispatch({ type: "touch", slug: ELEMENTS[0].slug }), 3000);
    return () => window.clearTimeout(t);
  }, [seen]);
  const busy = SLUGS.some((k) => s.pending[k] !== null);
  const picked = SLUGS.some((k) => tried[k]);
  const prev = (active + ELEMENTS.length - 1) % ELEMENTS.length;
  const next = (active + 1) % ELEMENTS.length;
  // The edge layers show while any item shows (or is leaving) a new look.
  const changed = SLUGS.some((k) => s.look[k] !== 0 || (s.under[k] ?? 0) !== 0);

  const alt = `A living room with ${ALL.map((el) => describe(el, el.looks[s.look[el.slug]])).join(", ")} and a wooden blind`;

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
              Tap {LIST}, or pick {PICK}, to see them change.
            </p>
          </div>

          {/* minmax(0, 1fr) on phones too: the single column may shrink below the panel's natural width (at 320 px
              the swatch grid is wider than the column, and the room's -mx-3 frame then sticks out 2 px). */}
          <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-6 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-center lg:gap-7 xl:grid-cols-[minmax(0,1fr)_24rem]">
            {/* The room: 16:9 from 640 px; on phones 4:3 and zoomed in (PHONE_ZOOM), using the full width of
                the beige box. Everything placed on the photo is inside the stage, the photo's own 16:9. */}
            <div className="-mx-3 sm:mx-0" data-reveal style={{ ["--reveal-delay" as string]: 1 }}>
              <div
                ref={frame}
                className={`room-frame relative aspect-[4/3] overflow-hidden rounded-[1.25rem] bg-stone select-none sm:aspect-[16/9] sm:rounded-[1.75rem] ${seen ? "room-in" : ""}`}
                data-busy={busy ? "" : undefined}
                aria-busy={busy}
                onPointerDown={(e) => touchAt(e.target)}
                onPointerEnter={() => touch(ELEMENTS[active].slug)}
                onFocus={(e) => touchAt(e.target)}
                onKeyDown={(e) => touchAt(e.target)}
              >
                {/* The stage: the photo's own 16:9 box, on which the photo, layers, tap areas and tap points
                    are placed in shares of the photo. From 640 px it fills the frame; on phones it is as tall
                    as the 4:3 frame and centred (cqh: the frame's height, a size container). */}
                <div className="room-stage absolute inset-0 max-sm:right-auto max-sm:left-[calc(50%_-_50cqh*1672/941)] max-sm:w-[calc(100cqh*1672/941)]">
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

                {/* The edge layers, each at its object's depth. An item showing a new look hides its own. */}
                {s.mounted.includes("edges") &&
                  EDGES.map((o) => {
                    const w = o.edge[2] - o.edge[0];
                    const own = !isSlug(o.id) || s.look[o.id] === 0 || s.under[o.id] === 0;
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${o.id}-${s.retry[`edge:${o.id}`] ?? 0}`}
                        src={bust(edgeFile(o.id, PW), s.retry[`edge:${o.id}`] ?? 0)}
                        srcSet={setOf((x) => bust(edgeFile(o.id, x), s.retry[`edge:${o.id}`] ?? 0), o.edge)}
                        sizes={sizes(w / PW)}
                        alt=""
                        aria-hidden="true"
                        width={w}
                        height={o.edge[3] - o.edge[1]}
                        loading="eager"
                        decoding="async"
                        draggable={false}
                        data-edge={o.id}
                        className="room-layer"
                        style={{ ...box(o.edge), opacity: changed && own ? 1 : 0, zIndex: 10 + 3 * o.z }}
                        onLoad={(e) => loaded(e.currentTarget, `edge:${o.id}`)}
                        onError={() => failed(`edge:${o.id}`)}
                      />
                    );
                  })}

                {/* Each item's look layers, at its depth, over the edge layers. A new look wipes in from the
                    top over the old one; going back to the client's own wipes the old layer away from the top. */}
                {ELEMENTS.flatMap((el) => {
                  const w = el.box[2] - el.box[0];
                  const now = s.look[el.slug];
                  const old = s.under[el.slug];
                  return el.looks.map((l, j) => {
                    if (j === 0 || !s.mounted.includes(layerId(el.slug, j))) return null;
                    const top = j === now;
                    const leaving = j === old && now === 0;
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${el.slug}-${l.key}-${s.retry[layerId(el.slug, j)] ?? 0}`}
                        src={bust(layerFile(el.slug, l.key, PW), s.retry[layerId(el.slug, j)] ?? 0)}
                        srcSet={setOf((x) => bust(layerFile(el.slug, l.key, x), s.retry[layerId(el.slug, j)] ?? 0), el.box)}
                        sizes={sizes(w / PW)}
                        alt=""
                        aria-hidden="true"
                        width={w}
                        height={el.box[3] - el.box[1]}
                        loading="eager"
                        decoding="async"
                        draggable={false}
                        data-item={el.slug}
                        data-layer={l.key}
                        className={`room-layer ${top && old !== null ? "room-layer-in" : leaving ? "room-layer-out" : ""}`}
                        style={{ ...box(el.box), opacity: top || j === old ? 1 : 0, zIndex: 10 + 3 * el.z + (top ? 1 : 0), ["--wipe" as string]: el.wipe } as CSSProperties}
                        onLoad={(e) => loaded(e.currentTarget, layerId(el.slug, j))}
                        onError={() => failed(layerId(el.slug, j))}
                        onAnimationEnd={(e) => {
                          if ((top && e.animationName === "room-layer-down") || (leaving && e.animationName === "room-layer-up")) dispatch({ type: "settle", slug: el.slug });
                        }}
                      />
                    );
                  });
                })}

                {/* Tap areas: the outline of each listed item; each shows that item's next look. */}
                {ELEMENTS.flatMap((el) =>
                  el.taps.map((t, k) => (
                    <button
                      key={`${el.slug}-${k}`}
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      data-area={el.slug}
                      className="room-area"
                      style={{ ...box(t.box), clipPath: t.clipPath, zIndex: 100 + el.z }}
                      onClick={() => nextLook(at(el.slug))}
                    />
                  )),
                )}

                {/* Tap points */}
                {ELEMENTS.map((el, i) => {
                  const on = tried[el.slug] && active === i;
                  return (
                    <button
                      key={el.slug}
                      type="button"
                      onClick={() => nextLook(i)}
                      aria-label={`${el.name}: ${el.looks[chosen(s, el.slug)].name}. Show the next ${noun(el)}`}
                      data-spot={el.slug}
                      className="room-spot flex h-12 w-12 items-center justify-center sm:h-11 sm:w-11"
                      style={{ ...point(SPOTS[el.slug]), zIndex: 200, ["--i" as string]: i } as CSSProperties}
                    >
                      {/* The dot is larger on phones (28 px, with a 48 px tap area) than from 640 px (24 px, 44 px). */}
                      {!tried[el.slug] && <span aria-hidden="true" className="spot-ring absolute h-7 w-7 rounded-full bg-white/70 sm:h-6 sm:w-6" style={{ animationDelay: `${i * 340}ms` }} />}
                      <span
                        aria-hidden="true"
                        className={`relative flex h-7 w-7 items-center justify-center rounded-full shadow-[0_4px_14px_rgba(0,0,0,0.35)] transition-[transform,background-color] duration-300 sm:h-6 sm:w-6 ${
                          on ? "scale-110 bg-terracotta" : "bg-white hover:scale-110"
                        }`}
                      >
                        <span className={`block h-2.5 w-2.5 rounded-full transition-colors duration-300 sm:h-2 sm:w-2 ${on ? "bg-white" : "bg-terracotta"}`} />
                      </span>
                    </button>
                  );
                })}
                </div>

                {/* Shown only when a pick is still waiting for its files after a moment (a slow connection). */}
                <span className="room-busy pointer-events-none absolute top-3 right-3" style={{ zIndex: 200 }} aria-hidden="true" />

                <p
                  className="room-hint pointer-events-none absolute top-4 left-4 rounded-full bg-ivory/95 px-4 py-2 text-[0.8rem] font-medium text-ink shadow-[0_6px_20px_-10px_rgba(0,0,0,0.4)]"
                  style={{ zIndex: 200 }}
                  data-gone={picked ? "" : undefined}
                  aria-hidden={picked}
                >
                  Tap {LIST} to change them
                </p>
              </div>
            </div>

            {/* The item open in the panel and its looks. Every item's contents share one grid cell, so the
                panel keeps the tallest one's height and nothing below it moves when the item changes. */}
            <div data-reveal style={{ ["--reveal-delay" as string]: 2 }} onPointerDown={() => touch(ELEMENTS[active].slug)} onFocus={() => touch(ELEMENTS[active].slug)} onKeyDown={() => touch(ELEMENTS[active].slug)}>
              <p className="sr-only" aria-live="polite">
                {said}
              </p>
              <div className="flex h-full flex-col rounded-[1.75rem] bg-ivory p-6 sm:p-7">
                {/* The item's name, and arrows to the other items (they stay put while the looks below slide in). */}
                <p key={`label-${active}`} className={`section-label ${dir ? "look-panel-in" : ""}`}>
                  {collection(ELEMENTS[active])?.name ?? ELEMENTS[active].name}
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
                    const sel = chosen(s, el.slug);
                    const current = el.looks[sel];
                    const full = current.full ?? current.name;
                    const col = collection(el);
                    const swatches = opened.includes(el.slug);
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
                          {el.pick}
                        </p>
                        <div role="radiogroup" aria-labelledby={`room-pick-${el.slug}`} className="mt-3 grid grid-cols-4 gap-3">
                          {el.looks.map((l, j) => (
                            // The swatch alone, with no name under it or beside it (the client's choice, 18 and 19 Dec
                            // 2026); screen readers read the look's name from aria-label and the live region.
                            <button
                              key={l.key}
                              type="button"
                              role="radio"
                              aria-checked={j === sel}
                              aria-label={l.full ?? l.name}
                              onClick={() => show(i, j)}
                              onPointerEnter={() => touch(el.slug, j)}
                              onFocus={() => touch(el.slug, j)}
                              data-look={l.key}
                              className="group flex justify-center"
                            >
                              <span
                                className={`block min-w-0 rounded-full p-[3px] transition-[box-shadow,transform] duration-300 group-hover:scale-105 ${
                                  j === sel ? "shadow-[0_0_0_2px_var(--color-terracotta)]" : "shadow-[0_0_0_1px_rgba(20,20,20,0.15)]"
                                }`}
                              >
                                {swatches ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={swatchFile(el.slug, l.key)} alt="" width={56} height={56} loading="lazy" decoding="async" onError={(e) => retrySwatch(e.currentTarget)} className="block aspect-square h-auto w-14 max-w-full rounded-full object-cover" />
                                ) : (
                                  // Same size as the swatch, so the panel's height never changes.
                                  <span aria-hidden="true" className="block aspect-square h-auto w-14 max-w-full rounded-full" />
                                )}
                              </span>
                            </button>
                          ))}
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
                          {col && (
                            <SiteLink
                              href={col.href}
                              className="btn inline-flex h-12 items-center gap-2 rounded-full border border-ink/15 px-5 text-[0.85rem] font-medium hover:border-ink hover:bg-ink hover:text-ivory"
                            >
                              View {col.name}
                              <ArrowRightIcon className="btn-arrow h-4 w-4" />
                            </SiteLink>
                          )}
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
