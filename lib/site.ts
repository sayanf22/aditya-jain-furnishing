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
export function pageMeta(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: "Delta Furnishings", locale: "en_IN", url: path, title: `${title} | Delta Furnishings`, description, images: [OG_IMAGE] },
  };
}

/** Absolute address of a path on the site. */
export const absoluteUrl = (path: string): string => new URL(path, SITE_URL).toString();

/** JSON for a <script type="application/ld+json"> tag, with "<" escaped so the data can't close the tag (Next.js JSON-LD guide). */
export const jsonLd = (data: unknown): string => JSON.stringify(data).replace(/</g, "\\u003c");
