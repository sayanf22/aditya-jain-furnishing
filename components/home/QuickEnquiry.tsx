// Section 06 · Quick enquiry, in a rounded sand panel: a dark card with the ways
// to reach the showroom (WhatsApp, call, Instagram once a handle is added, the
// address) and the enquiry form card beside it, both the same height (stacked
// on phones and tablets). From 1024px the dark card is as tall as the form, so the
// showroom photo (the Contact page's, changeable in the dashboard) fills its middle.
import { enquiryMessage, instagramLink, mapsLink, phoneLink, whatsappLink, type ContactInfo } from "@/lib/contact";
import { EnquiryForm } from "../EnquiryForm";
import { ArrowUpRightIcon, InstagramIcon, MapPinIcon, PhoneIcon, WhatsAppIcon } from "../icons";
import type { SitePhoto } from "@/lib/content";
import { RevealImage } from "../RevealImage";
import { Words } from "../Words";

type Props = { contact: ContactInfo; showroom?: SitePhoto };

const delay = (n: number) => ({ ["--reveal-delay" as string]: n });
const OUTLINE = "btn flex h-14 items-center justify-center gap-2.5 rounded-full border border-ivory/25 px-6 text-[0.9rem] font-medium text-ivory hover:border-ivory hover:bg-ivory hover:text-ink";

export function QuickEnquiry({ contact, showroom }: Props) {
  const whatsapp = whatsappLink(contact, enquiryMessage(contact));
  const tel = phoneLink(contact);
  const instagram = instagramLink(contact);

  return (
    // Space above, so this panel never touches the sand panel of the section before it.
    <section className="px-3 pt-8 pb-12 sm:px-5 sm:pt-12 sm:pb-16 lg:px-6 lg:pt-16 lg:pb-20" aria-labelledby="enquiry-title" id="enquire">
      <div className="mx-auto max-w-[108rem] rounded-[2rem] bg-sand lg:rounded-[2.5rem]">
        {/* The shell's widths from 640px; 0.75rem a side on phones so the cards have room. */}
        <div className="mx-auto grid w-full max-w-[104rem] gap-3 p-3 sm:gap-5 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:px-10 lg:py-20 xl:px-12 2xl:px-16">
          {/* Ways to reach the showroom */}
          <div className="flex min-w-0 flex-col rounded-[1.75rem] bg-night p-6 text-ivory sm:p-10 lg:p-12">
            <p className="section-label text-terracotta-light!" data-reveal>
              Enquiry
            </p>
            <h2 id="enquiry-title" className="section-title mt-3" data-words>
              <Words parts={["Visit or", { accent: "message us" }]} />
            </h2>
            <p className="mt-4 max-w-sm text-[1rem] leading-relaxed text-ivory/70" data-reveal style={delay(2)}>
              For your home or a client&apos;s project.
            </p>

            {/* Desktop: the showroom photo takes the height left between the heading and the
                buttons. Left out when the dashboard hides it; the buttons then sit at the bottom. */}
            {showroom && (
              <RevealImage
                image={showroom.image}
                place={showroom.place}
                alt={showroom.alt ?? "Inside a furnished room"}
                // The dark card from 1024px: 0.85 / 2 of the page width less the paddings, at most 36rem.
                sizes="(min-width: 1728px) 36rem, (min-width: 1024px) calc(42.5vw - 8rem), 100vw"
                className="live-hide-empty mt-8 hidden min-h-[12rem] flex-1 rounded-[1.25rem] lg:block"
                cover="var(--color-night)"
                delay={3}
              />
            )}

            <div className="mt-8 flex flex-col gap-3 sm:flex-row lg:mt-auto lg:flex-col lg:pt-8" data-reveal style={delay(3)}>
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener"
                  className="btn flex h-14 items-center justify-center gap-2.5 rounded-full bg-terracotta px-6 text-[0.9rem] font-medium text-white hover:bg-terracotta-dark sm:flex-1 lg:flex-none"
                >
                  <WhatsAppIcon className="h-5 w-5" />
                  Message us
                </a>
              )}
              {tel && (
                <a href={tel} className={`${OUTLINE} sm:flex-1 lg:flex-none`}>
                  <PhoneIcon className="h-5 w-5" />
                  Call the showroom
                </a>
              )}
              {instagram && (
                <a href={instagram} target="_blank" rel="noopener" className={`${OUTLINE} sm:flex-1 lg:flex-none`}>
                  <InstagramIcon className="h-5 w-5" />
                  Instagram
                </a>
              )}
            </div>

            {/* The address sits on the card's bottom line. */}
            <a
              href={mapsLink()}
              target="_blank"
              rel="noopener"
              className="group mt-8 flex items-center gap-4 border-t border-ivory/12 pt-7"
              data-reveal
              style={delay(4)}
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ivory/8 text-terracotta-light">
                <MapPinIcon className="h-5 w-5" />
              </span>
              <address className="min-w-0 flex-1 text-[0.92rem] leading-snug not-italic">
                <span className="block font-medium">{contact.legalName}</span>
                <span className="mt-0.5 block text-ivory/65">
                  {contact.addressLine1}, {contact.addressLine2}
                </span>
              </address>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-ivory/20 text-ivory/80 transition-colors duration-300 group-hover:border-ivory group-hover:bg-ivory group-hover:text-ink">
                <span className="sr-only">Get directions</span>
                <ArrowUpRightIcon className="h-4 w-4" />
              </span>
            </a>
          </div>

          <div className="min-w-0" data-reveal style={delay(2)}>
            <EnquiryForm source="home" whatsappHref={whatsapp} className="h-full" />
          </div>
        </div>
      </div>
    </section>
  );
}
