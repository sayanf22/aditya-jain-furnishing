// robots.txt: everything public may be crawled; the dashboard and the API may not.
import type { MetadataRoute } from "next";
import { absoluteUrl, SITE_HOST } from "@/lib/site";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: SITE_HOST,
  };
}
