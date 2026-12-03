// Live photos: the photo of every photo place as it is now, so a photo saved
// in the dashboard shows on the pre-rendered pages at once, without a rebuild.
//
// How it fits together:
//   - Each photo place has an id (livePlace below): a collection card, a
//     type card, a design's main photo, or a replaceable site place.
//   - On every dashboard save that can change a photo, the Worker works out
//     each place's photo with the same code the build uses and stores the
//     ones that changed since the build in D1 (lib/server/live-images.ts).
//   - On a page view the Worker reads those changes (usually none) and, when
//     there are some, rewrites the photo attributes in the page's HTML and
//     adds the changes as a JSON block (LIVE_DATA_ID), so the components
//     (components/LivePhoto.tsx) show the same photos after hydration and on
//     client navigation.
// After the next rebuild the pages carry the photos themselves and the list
// of changes is empty again.
//
// No server-only imports: client components use this file too.

export type ImageSource = {
  src: string;
  srcSet: string;
  width: number;
  height: number;
};

/** A place's photo: key (m/<hash> or demo/<name>), widths smallest first, width, height. */
export type LiveValue = { k: string; w: number[]; W: number; H: number };
/** Place id -> its photo now; null means the place has no photo. */
export type LiveMap = Record<string, LiveValue | null>;

/** id of the <script type="application/json"> block the Worker adds to <head>. */
export const LIVE_DATA_ID = "live-images";

export const livePlace = {
  category: (id: number) => `c${id}`,
  type: (id: number) => `s${id}`,
  design: (id: number) => `p${id}`,
  site: (slot: string) => `site:${slot}`,
};

const KEY = /^(m\/[0-9a-f]{16}|demo\/[A-Za-z0-9._-]{1,80})$/;
const PLACE = /^([csp][0-9]{1,12}|site:[a-z0-9._-]{1,40})$/;
const int = (x: unknown, max: number): x is number => typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= max;

export function isLiveValue(x: unknown): x is LiveValue {
  if (!x || typeof x !== "object") return false;
  const v = x as Record<string, unknown>;
  return (
    typeof v.k === "string" &&
    KEY.test(v.k) &&
    Array.isArray(v.w) &&
    v.w.length >= 1 &&
    v.w.length <= 8 &&
    v.w.every((w) => int(w, 4096)) &&
    int(v.W, 16384) &&
    int(v.H, 16384)
  );
}

export const isLivePlace = (place: string) => PLACE.test(place);

/** The <img> values for a place's photo. The middle size is the src, for browsers that ignore srcset. */
export function sourceFor(v: LiveValue): ImageSource {
  const base = `/${v.k}`;
  const fallback = v.w[Math.min(1, v.w.length - 1)];
  return {
    src: `${base}-${fallback}.webp`,
    srcSet: v.w.map((w) => `${base}-${w}.webp ${w}w`).join(", "),
    width: v.W,
    height: v.H,
  };
}

/** Reads the JSON block; anything that is not a valid place and photo is dropped. */
export function parseLiveMap(text: string): LiveMap {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  const out: LiveMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [place, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isLivePlace(place)) continue;
    if (value === null) out[place] = null;
    else if (isLiveValue(value)) out[place] = value;
  }
  return out;
}

/** JSON for an HTML <script> block: <, >, &, U+2028 and U+2029 escaped, so the text can never end the block. */
export function encodeLiveMap(map: LiveMap): string {
  return JSON.stringify(map).replace(/[<>&\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Design frames are 4:5. A photo of another shape sits whole over a blurred copy of itself. */
export const FRAME = 4 / 5;
export const fitsFrame = (width: number, height: number) => Math.abs(width / height - FRAME) < 0.02;

/** The photo a place shows: the live one when the place is in the map, otherwise the one baked into the page. */
export function resolveLive(map: LiveMap, place: string | undefined, baked: ImageSource | null): ImageSource | null {
  if (!place || !Object.prototype.hasOwnProperty.call(map, place)) return baked;
  const v = map[place];
  return v ? sourceFor(v) : null;
}
