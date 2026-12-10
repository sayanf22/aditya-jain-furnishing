// Section 06 · Quick enquiry, in a rounded sand panel with two parts: first the
// ways to reach the showroom (WhatsApp, call, Instagram once a handle is added,
// the address), then the enquiry form on its own below.
import { enquiryMessage, instagramLink, mapsLink, phoneLink, whatsappLink, type ContactInfo } from "@/lib/contact";
import { EnquiryForm } from "../EnquiryForm";
import { ArrowUpRightIcon, InstagramIcon, MapPinIcon, PhoneIcon, WhatsAppIcon } from "../icons";
import { Words } from "../Words";

type Props = { contact: ContactInfo };

const delay = (n: number) => ({ ["--reveal-delay" as string]: n });
const OUTLINE = "btn flex h-14 items-center justify-center gap-2.5 rounded-full border border-ink/20 px-6 text-[0.9rem] font-medium hover:border-ink hover:bg-ink hover:text-ivory sm:flex-1";

export function QuickEnquiry({ contact }: Props) {
  const whatsapp = whatsappLink(contact, enquiryMessage(contact));
  const tel = phoneLink(contact);
  const instagram = instagramLink(contact);

  return (
    <section className="px-3 pb-12 sm:px-5 sm:pb-16 lg:px-6 lg:pb-20" aria-labelledby="enquiry-title" id="enquire">
      <div className="mx-auto max-w-[108rem] rounded-[2rem] bg-sand lg:rounded-[2.5rem]">
        {/* The shell's widths from 640px; 1rem a side on phones so the form has room. */}
        <div className="mx-auto w-full max-w-[104rem] px-4 py-14 sm:px-8 sm:py-20 lg:px-10 lg:py-24 xl:px-12 2xl:px-16">
          {/* Part 1 · Visit or message us */}
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-end lg:gap-20 xl:gap-28">
            <div className="px-1 sm:px-0">
              <p className="section-label" data-reveal>
                Enquiry
              </p>
              <h2 id="enquiry-title" className="section-title mt-3" data-words>
                <Words parts={["Visit or", { accent: "message us" }]} />
              </h2>
              <p className="mt-4 max-w-md text-[1rem] leading-relaxed text-balance text-ink-soft" data-reveal style={delay(2)}>
                For your home or a client&apos;s project.
              </p>
            </div>

            <div className="min-w-0">
              <div className="flex flex-col gap-3 sm:flex-row" data-reveal style={delay(3)}>
                {whatsapp && (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noopener"
                    className="btn flex h-14 items-center justify-center gap-2.5 rounded-full bg-terracotta px-6 text-[0.9rem] font-medium text-white hover:bg-terracotta-dark sm:flex-1"
                  >
                    <WhatsAppIcon className="h-5 w-5" />
                    Message us
                  </a>
                )}
                {tel && (
                  <a href={tel} className={OUTLINE}>
                    <PhoneIcon className="h-5 w-5" />
                    Call the showroom
                  </a>
                )}
                {instagram && (
                  <a href={instagram} target="_blank" rel="noopener" className={OUTLINE}>
                    <InstagramIcon className="h-5 w-5" />
                    Instagram
                  </a>
                )}
              </div>

              <a
                href={mapsLink()}
                target="_blank"
                rel="noopener"
                className="contact-option group mt-3 flex items-center gap-4 rounded-2xl bg-ivory/70 p-4 sm:p-5"
                data-reveal
                style={delay(4)}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-terracotta/10 text-terracotta">
                  <MapPinIcon className="h-5 w-5" />
                </span>
                <address className="min-w-0 flex-1 text-[0.92rem] leading-snug not-italic">
                  <span className="block font-semibold">{contact.legalName}</span>
                  <span className="mt-0.5 block text-ink-soft">
                    {contact.addressLine1}, {contact.addressLine2}
                  </span>
                </address>
                <span className="contact-arrow flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-ink/10 text-ink/60">
                  <span className="sr-only">Get directions</span>
                  <ArrowUpRightIcon className="h-4 w-4" />
                </span>
              </a>
            </div>
          </div>

          {/* Part 2 · The form, on its own below (a white card from 640px; a line above it on phones). */}
          <div className="mt-12 border-t border-ink/10 pt-10 sm:mt-14 sm:border-0 sm:pt-0 lg:mt-16" data-reveal style={delay(2)}>
            <EnquiryForm source="home" whatsappHref={whatsapp} />
          </div>
        </div>
      </div>
    </section>
  );
}
