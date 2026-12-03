"use client";

// The live photo list the Worker adds to a page when photos changed since the
// build (lib/live-images.ts). Hydration uses the empty server value, so it
// matches the page as built; right after, React renders again with the list
// (useSyncExternalStore), which is what the Worker already wrote into the
// HTML. Client navigation, "Show more" and the design viewer use it too.
import { useSyncExternalStore } from "react";
import { LIVE_DATA_ID, parseLiveMap, type LiveMap } from "@/lib/live-images";

const EMPTY: LiveMap = Object.freeze({}) as LiveMap;
let cached: LiveMap | null = null;

/** The list never changes while a page is open: nothing to subscribe to. */
const subscribe = () => () => {};
function getSnapshot(): LiveMap {
  if (cached) return cached;
  const text = document.getElementById(LIVE_DATA_ID)?.textContent;
  cached = text ? parseLiveMap(text) : EMPTY;
  return cached;
}
const getServerSnapshot = () => EMPTY;

export function useLiveMap(): LiveMap {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
