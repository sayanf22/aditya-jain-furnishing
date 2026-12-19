// Home page, in the order set by the revised agreement (§02):
// 01 Hero · 02 Main categories · 03 Interactive home décor, as one
// interactive room (13 Nov 2026: the client asked for the "Our looks"
// Watch & Buy section to be merged into it) · 04 Reviews (from the Google
// listing, with "Rate us on Google") · 05 Quick enquiry (with the enquiry form).
// Pre-rendered at build time from D1, so a visit doesn't render anything on
// the Worker.
import { Suspense } from "react";
import { preload } from "react-dom";
import { Categories } from "@/components/home/Categories";
import { Hero } from "@/components/home/Hero";
import { Marquee } from "@/components/home/Marquee";
import { QuickEnquiry } from "@/components/home/QuickEnquiry";
import { RoomStudio } from "@/components/home/room/RoomStudio";
import { Testimonials } from "@/components/home/Testimonials";
import { whatsappLink } from "@/lib/contact";
import type { Metadata } from "next";
import { getHomeContent, getSitePhotos } from "@/lib/content";
import { OG_IMAGE } from "@/lib/site";

export const dynamic = "force-static";

// The home page keeps the site-wide title and description (app/layout.tsx) and adds its own address.
// openGraph is set in full because Next.js replaces a nested openGraph object rather than merging it.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Delta Furnishings",
    locale: "en_IN",
    url: "/",
    title: "Delta Furnishings | Fabrics & Home Furnishings, Kirti Nagar, New Delhi",
    description: "Your destination for fabrics and home furnishings in Kirti Nagar, New Delhi.",
    images: [OG_IMAGE],
  },
};

export default async function Home() {
  const [home, photos] = await Promise.all([getHomeContent(), getSitePhotos()]);
  const whatsappBase = whatsappLink(home.contact);
  const city = home.contact.addressLine2.split(" ").slice(0, -1).join(" ") || home.contact.addressLine2;
  // The first slide's photo as a resource hint in the page's route data. React adds one by itself for
  // an <img> drawn on the server (PageHero's header photo has it), but Hero is a client component, so
  // without this a visitor coming back to Home from another page would only start the photo once
  // React has drawn the slide. Same srcset and sizes as the slide's <img>, so the HTML still has a
  // single preload for it (React keys image preloads by those two).
  const first = home.heroSlides[0]?.image;
  if (first) preload(first.src, { as: "image", imageSrcSet: first.srcSet, imageSizes: "100vw", fetchPriority: "high" });

  // Each section is its own Suspense boundary. The HTML is complete either
  // way (the page is pre-rendered), but React can then hydrate the sections
  // one at a time and let the browser breathe in between, instead of one
  // long task that blocks taps on a slower phone.
  return (
    <main>
      <Hero slides={home.heroSlides} eyebrow={{ brand: home.contact.businessName, place: city }} />
      <Marquee items={[...home.categories.map((c) => c.name), "Showroom in Kirti Nagar, New Delhi"]} />
      <Suspense fallback={null}>
        <Categories categories={home.categories} />
      </Suspense>
      <Suspense fallback={null}>
        <RoomStudio room={home.room} whatsappBase={whatsappBase} />
      </Suspense>
      <Suspense fallback={null}>
        <Testimonials items={home.testimonials} />
      </Suspense>
      <Suspense fallback={null}>
        <QuickEnquiry contact={home.contact} showroom={photos("contact.showroom")} />
      </Suspense>
    </main>
  );
}
