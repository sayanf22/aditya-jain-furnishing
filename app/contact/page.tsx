// Contact: every way to reach the showroom, the showroom itself (photo,
// address, map) and the enquiry form, each in its own section
// (agreement §02: enquiry form, chat, Instagram, phone). Opens with a
// full-width photo like the other pages. Pre-rendered at build time from
// D1. The Instagram option appears once a handle is added in the settings.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { EnquiryForm } from "@/components/EnquiryForm";
import { ArrowRightIcon, ArrowUpRightIcon, InstagramIcon, MapPinIcon, PhoneIcon, WhatsAppIcon } from "@/components/icons";
import { PageHero } from "@/components/PageHero";
import { RevealImage } from "@/components/RevealImage";
import { GOOGLE_LISTING_URL, MAP_EMBED_URL, enquiryMessage, instagramLink, mapsLink, phoneLink, whatsappLink } from "@/lib/contact";
import { contactFrom, getSettings, getSitePhotos } from "@/lib/content";
import { pageMeta } from "@/lib/site";

export const dynamic = "force-static";

export const metadata: Metadata = pageMeta(
  "/contact",
  "Contact",
  "Call, message or visit the Delta Furnishings showroom in Kirti Nagar, New Delhi, or send an enquiry about your furnishing requirements.",
);

const delay = (n: number) => ({ ["--reveal-delay" as string]: n });

export default async function ContactPage() {
  const [settings, photos] = await Promise.all([getSettings(), getSitePhotos()]);
  const contact = contactFrom(settings);
  const whatsapp = whatsappLink(contact, enquiryMessage(contact));
  const tel = phoneLink(contact);
  const instagram = instagramLink(contact);
  const directions = mapsLink();

  const options: Option[] = [];
  if (whatsapp) options.push({ href: whatsapp, external: true, icon: <WhatsAppIcon className="h-5 w-5" />, title: "Message us", detail: "Chat with the showroom", accent: true });
  if (tel) options.push({ href: tel, icon: <PhoneIcon className="h-5 w-5" />, title: "Call the showroom", detail: contact.phoneDisplay ?? "" });
  if (instagram) options.push({ href: instagram, external: true, icon: <InstagramIcon className="h-5 w-5" />, title: "Instagram", detail: `@${contact.instagramHandle!.replace(/^@/, "")}` });
  options.push({ href: directions, external: true, icon: <MapPinIcon className="h-5 w-5" />, title: "Get directions", detail: contact.addressLine2 });

  return (
    <main>
      <PageHero
        id="contact-title"
        label="Contact"
        title={["Talk to", { accent: "the showroom" }]}
        intro={"Let’s bring your vision to life with fabrics and furnishings that transform every space.\nConnect with us to find the perfect solution to your requirements!"}
        image={photos("contact.hero").image}
        alt={photos("contact.hero").alt ?? "White sheer curtains at a window"}
        size="short"
      />

      {/* 1 · Ways to reach us: one card each; side by side from 1024px. */}
      <section className="shell pt-12 sm:pt-16 lg:pt-20" aria-label="Ways to reach us">
        <ul className={`grid gap-3 sm:gap-4 ${options.length === 4 ? "sm:grid-cols-2 xl:grid-cols-4" : "lg:grid-cols-3"}`}>
          {options.map((o, i) => (
            <li key={o.title} className="min-w-0" data-reveal style={delay(i)}>
              <a
                href={o.href}
                {...(o.external ? { target: "_blank", rel: "noopener" } : {})}
                className="contact-option group flex h-full items-center gap-4 rounded-[1.25rem] border border-ink/10 bg-white/60 p-4 sm:gap-5 sm:p-5 lg:p-6"
              >
                <span
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ${
                    o.accent ? "bg-terracotta text-white" : "bg-terracotta/10 text-terracotta group-hover:bg-terracotta group-hover:text-white"
                  }`}
                >
                  {o.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[1rem] font-medium sm:text-[1.05rem]">{o.title}</span>
                  <span className="mt-0.5 block truncate text-[0.88rem] text-muted">{o.detail}</span>
                </span>
                <span className="contact-arrow flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-ink/10 text-ink/60">
                  {o.external ? <ArrowUpRightIcon className="h-4 w-4" /> : <ArrowRightIcon className="h-4 w-4" />}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {/* 2 · The showroom: photo and address, with the map beside them from 1024px
          (below them on phones and tablets). */}
      <section className="shell py-12 sm:py-16 lg:py-20" aria-labelledby="showroom-title">
        <div className="grid overflow-hidden rounded-[1.5rem] bg-night text-ivory lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:rounded-[2rem]" data-reveal>
          <div className="min-w-0">
            {/* Always in the markup; with no photo the whole photo area is left out
                (".live-hide-empty" in globals.css), also when that changes after the build. */}
            <RevealImage
              image={photos("contact.showroom").image}
              place={photos("contact.showroom").place}
              alt={photos("contact.showroom").alt ?? "Inside a furnished room"}
              // The left column from 1024px (1 : 1.2 of the page width less the shell padding,
              // 2.5 / 3rem a side), otherwise the page width less 1.25 / 2rem a side.
              sizes="(min-width: 1280px) calc((100vw - 6rem) * 0.455), (min-width: 1024px) calc((100vw - 5rem) * 0.455), (min-width: 640px) calc(100vw - 4rem), calc(100vw - 2.5rem)"
              className="live-hide-empty aspect-[16/9]"
              cover="var(--color-night)"
              delay={1}
            />
            <div className="p-6 sm:p-8 lg:p-10">
              <p id="showroom-title" className="text-[0.72rem] font-semibold tracking-[0.22em] text-terracotta-light uppercase">
                Showroom
              </p>
              <address className="mt-4 text-[0.98rem] leading-relaxed not-italic sm:text-[1.02rem]">
                <span className="block text-[1.15rem] font-medium sm:text-[1.25rem]">{contact.legalName}</span>
                <span className="mt-1 block text-ivory/80">{contact.addressLine1}</span>
                <span className="block text-ivory/80">{contact.addressLine2}</span>
              </address>
              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-ivory/10 pt-5">
                <a href={GOOGLE_LISTING_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-[0.78rem] font-semibold tracking-[0.1em] text-terracotta-light uppercase">
                  <span className="link-line">Reviews on Google</span>
                  <ArrowUpRightIcon className="h-4 w-4" />
                </a>
                {contact.gstin && <p className="text-[0.75rem] tracking-[0.08em] text-ivory/50">GSTIN {contact.gstin}</p>}
              </div>
            </div>
          </div>
          <div className="relative aspect-[4/3] min-w-0 sm:aspect-[16/9] lg:aspect-auto lg:min-h-[26rem]">
            <iframe
              title="Delta Furnishings on Google Maps"
              src={MAP_EMBED_URL}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="absolute inset-0 block h-full w-full border-0"
            />
          </div>
        </div>
      </section>

      {/* 3 · The enquiry form, in its own sand panel. */}
      <section id="enquire" className="scroll-mt-24 px-3 pb-12 sm:px-5 sm:pb-16 lg:px-6 lg:pb-20" aria-labelledby="enquiry-form-title">
        <div className="mx-auto max-w-[108rem] rounded-[2rem] bg-sand lg:rounded-[2.5rem]">
          {/* The shell's widths from 640px; 1rem a side on phones so the form has room. */}
          <div className="mx-auto w-full max-w-[104rem] px-4 py-10 sm:px-8 sm:py-16 lg:px-10 lg:py-20 xl:px-12 2xl:px-16" data-reveal>
            <EnquiryForm source="contact" whatsappHref={whatsapp} />
          </div>
        </div>
      </section>
    </main>
  );
}

type Option = { href: string; external?: boolean; icon: ReactNode; title: string; detail: string; accent?: boolean };
