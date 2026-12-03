// sitemap.xml: every public page, made at build time from the same collection tree the pages use,
// so a collection or type added in the dashboard is listed after the next publish. Only <loc> and
// <lastmod> are given: Google reads lastmod and ignores changefreq and priority (Google Search
// Central, "Build and submit a sitemap").
import type { MetadataRoute } from "next";
import { allPaths, getCatalogue } from "@/lib/catalogue";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalogue = await getCatalogue();
  const lastModified = new Date();
  const pages = ["/", "/collection", "/about", "/contact", ...allPaths(catalogue).map((slug) => `/collection/${slug.join("/")}`)];
  return pages.map((path) => ({ url: absoluteUrl(path), lastModified }));
}
