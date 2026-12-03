// Small text helpers for dates, sizes and counts.
import { api } from "./api";

/** Toast after a save that changed a photo: photos are on the website as soon as they are saved. */
export const PHOTO_SAVED = "Saved. The new photo is on the website now.";
export const PHOTO_SAVED_LATER = "Saved. The photo will be on the website within a few minutes.";

/**
 * After a save that changed a photo: puts the photos on the website (own request) and returns the toast
 * text that matches what happened.
 */
export async function photoSavedMessage(): Promise<string> {
  return (await refreshPhotos()) ? PHOTO_SAVED : PHOTO_SAVED_LATER;
}

/** Puts the saved photos on the website. False when that did not finish (the scheduled run redoes it within 3 minutes). */
export async function refreshPhotos(): Promise<boolean> {
  try {
    await api.post("/live/refresh");
    return true;
  } catch {
    return false;
  }
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return plural(days, "day") + " ago";
  return new Date(then).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function dateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Turns "Curtain-fabric_01.jpg" into "Curtain fabric 01". */
export function labelFromFileName(name: string): string {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}
