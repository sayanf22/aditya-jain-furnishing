import type { Metadata } from "next";

// The site's one public address. Search engines index this host only: the bare domain, plain http
// and the old workers.dev address redirect here (worker/index.ts), and every page names it as its
// canonical address (metadataBase in app/layout.tsx).
export const SITE_URL = "https://www.deltafurnishings.com";
export const SITE_HOST = "www.deltafurnishings.com";

/** Hosts that answer with a permanent redirect to SITE_URL (same path and query). */
export const REDIRECT_HOSTS = new Set(["deltafurnishings.com", "aditya-jain-furnishing.deltafurnishings-com.workers.dev"]);

/** Showroom position, from the Google Business listing (also used for the embedded map). */
export const SHOWROOM_GEO = { latitude: 28.647461, longitude: 77.142804 };

export const OG_IMAGE = { url: "/brand/logo-color.webp", width: 600, height: 209, alt: "Delta Furnishings" };

/**
 * Per-page search metadata: its own canonical address and a link preview with the same title,
 * description and address. (Next.js replaces, not merges, a nested openGraph object, so each page
 * sets the whole thing.)
 */
export function pageMeta(path: string, title: string, rawDescription: string): Metadata {
  const description = clip(rawDescription);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: "Delta Furnishings", locale: "en_IN", url: path, title: `${title} | Delta Furnishings`, description, images: [OG_IMAGE] },
    // Set per page too, or a page's link preview would carry the Home page's words.
    twitter: { card: "summary", title: `${title} | Delta Furnishings`, description },
  };
}

/**
 * A search-result description: Google shows about 155 to 160 characters, so a longer text is cut at the
 * last whole word and ends with "…". Shorter text is returned as it is.
 */
export function clip(text: string, max = 158): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "")}…`;
}

/** Absolute address of a path on the site. */
export const absoluteUrl = (path: string): string => new URL(path, SITE_URL).toString();

/** JSON for a <script type="application/ld+json"> tag, with "<" escaped so the data can't close the tag (Next.js JSON-LD guide). */
export const jsonLd = (data: unknown): string => JSON.stringify(data).replace(/</g, "\\u003c");
