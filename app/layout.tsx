import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Instrument_Sans } from "next/font/google";
import { FloatingContact } from "@/components/FloatingContact";
import { RevealObserver } from "@/components/RevealObserver";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { GOOGLE_LISTING_URL, enquiryMessage, phoneLink, whatsappLink } from "@/lib/contact";
import { contactFrom, getCategories, getSettings, namesInText } from "@/lib/content";
import { absoluteUrl, clip, jsonLd, OG_IMAGE, SHOWROOM_GEO, SITE_URL } from "@/lib/site";
import "./globals.css";

// Self-hosted at build time by next/font: regular to semibold, upright only.
const instrument = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal"],
  display: "swap",
  variable: "--font-instrument",
});

const SITE_DESCRIPTION = "Your destination for fabrics and home furnishings in Kirti Nagar, New Delhi.";

export async function generateMetadata(): Promise<Metadata> {
  const categories = await getCategories();
  // The search-result text: about 155 characters, the collections named in it (clip in lib/site.ts).
  const description = clip(`Fabrics and home furnishings in Kirti Nagar, New Delhi: ${namesInText(categories)}. Visit the showroom or enquire.`);
  return {
    // Every page's canonical address and link previews use the one public host (lib/site.ts).
    metadataBase: new URL(SITE_URL),
    title: {
      default: "Delta Furnishings | Fabrics & Home Furnishings, Kirti Nagar, New Delhi",
      template: "%s | Delta Furnishings",
    },
    description,
    applicationName: "Delta Furnishings",
    // No canonical here: a child page would inherit it and point at the home page. Each page sets its own
    // (pageMeta in lib/site.ts), with a matching link-preview address.
    openGraph: {
      type: "website",
      siteName: "Delta Furnishings",
      locale: "en_IN",
      title: "Delta Furnishings | Fabrics & Home Furnishings, Kirti Nagar, New Delhi",
      description,
      images: [OG_IMAGE],
    },
    twitter: { card: "summary", title: "Delta Furnishings", description },
    robots: { index: true, follow: true },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#f8f8f7",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [settings, categories] = await Promise.all([getSettings(), getCategories()]);
  const contact = contactFrom(settings);
  const whatsapp = whatsappLink(contact, enquiryMessage(contact));
  // Business details for search engines (schema.org HomeGoodsStore, a kind of LocalBusiness). Only facts
  // the site already shows: name, address, phone, map position and the Google listing. No hours, prices
  // or ratings (not confirmed by the client).
  const business = {
    "@context": "https://schema.org",
    "@type": "HomeGoodsStore",
    "@id": `${SITE_URL}/#business`,
    name: contact.businessName,
    legalName: contact.legalName,
    url: SITE_URL,
    logo: absoluteUrl("/brand/logo-color.webp"),
    image: absoluteUrl("/brand/logo-color.webp"),
    description: SITE_DESCRIPTION,
    ...(contact.phone ? { telephone: contact.phone } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: contact.addressLine1,
      addressLocality: "Kirti Nagar, New Delhi",
      addressRegion: "Delhi",
      postalCode: /\b\d{6}\b/.exec(contact.addressLine2)?.[0],
      addressCountry: "IN",
    },
    geo: { "@type": "GeoCoordinates", ...SHOWROOM_GEO },
    hasMap: GOOGLE_LISTING_URL,
    sameAs: [GOOGLE_LISTING_URL, ...(contact.instagramHandle ? [`https://www.instagram.com/${contact.instagramHandle.replace(/^@/, "")}`] : [])],
    ...(contact.gstin ? { taxID: contact.gstin } : {}),
  };
  const website = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: SITE_URL, name: contact.businessName, inLanguage: "en-IN", publisher: { "@id": `${SITE_URL}/#business` } };

  return (
    // suppressHydrationWarning: the inline script below adds the "js" class
    // before React loads, so the class list differs from the server HTML on
    // purpose. This only silences that one attribute on <html>.
    // data-scroll-behavior="smooth": globals.css scrolls smoothly, and since Next.js 16 that also applies
    // to route changes unless this attribute is set (node_modules/next/dist/docs/01-app/02-guides/
    // upgrading/version-16.md, "Scroll Behavior Override"). With it, a new page and Back/Forward start at
    // once at their scroll position, so the header photo is in view straight away; in-page links (#visit,
    // #enquire) still scroll smoothly, and the reduced-motion rule in globals.css keeps those instant.
    <html lang="en-IN" className={instrument.variable} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* Marks that JavaScript runs, so scroll-reveal styles only apply then. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
        {/* Structured data: plain data, not run as script, so the CSP hashes are not affected. */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd([business, website]) }} />
      </head>
      <body>
        <SiteHeader
          brand={contact.businessName}
          phoneHref={phoneLink(contact)}
          whatsappHref={whatsapp}
          address={`${contact.addressLine1}, ${contact.addressLine2}`}
        />
        {children}
        <Suspense fallback={null}>
          <SiteFooter contact={contact} categories={categories} />
        </Suspense>
        <FloatingContact phoneHref={phoneLink(contact)} messageHref={whatsapp} />
        <RevealObserver />
      </body>
    </html>
  );
}
