"use client";

// Site header. On pages that open with a full-width photo (Home, About Us,
// Contact) it sits transparent over the photo and turns solid ivory once
// the visitor scrolls; on other pages it is solid.
//
// Phone menu: a full-screen panel below the header. It fades and settles
// into place, the links follow one by one, and the menu icon's three lines
// turn into a cross. Only opacity and transform animate. The panel sits
// outside <header> on purpose: the header's backdrop blur would otherwise
// trap the fixed panel inside the header's own box.
import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { logoSrcSet } from "@/lib/logo";
import { hasPhotoHeader, isCurrent, NAV } from "@/lib/nav";
import { ArrowRightIcon, PhoneIcon, WhatsAppIcon } from "./icons";
import { SiteLink } from "./SiteLink";

// Shown logo width: h-10 / h-12 / h-14 at 600:209, and h-14 again on the wide screens where the
// root font size grows (112.5%, 125%, 150% in globals.css).
const LOGO_SIZES = "(min-width: 2800px) 242px, (min-width: 2200px) 201px, (min-width: 1800px) 181px, (min-width: 1024px) 161px, (min-width: 640px) 138px, 115px";

type Props = {
  brand: string;
  phoneHref: string | null;
  whatsappHref: string | null;
  address: string;
};

export function SiteHeader({ brand, phoneHref, whatsappHref, address }: Props) {
  const pathname = usePathname();
  const overlay = hasPhotoHeader(pathname);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the menu after navigating (state adjusted during render, as React
  // recommends, instead of in an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onResize = () => window.innerWidth >= 1024 && setOpen(false);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  const solid = !overlay || scrolled || open;

  return (
    <>
      <header
        className={`site-header fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow,color] duration-500 ${
          // Solid colour, no backdrop blur: a blur behind a fixed header is
          // redrawn on every scroll frame and makes scrolling stutter on
          // slower phones and laptops.
          solid ? "bg-ivory text-ink shadow-[0_1px_0_rgba(20,20,20,0.08)]" : "bg-transparent text-white"
        }`}
      >
        <div className="shell grid h-16 grid-cols-[1fr_auto_1fr] items-center sm:h-20">
          <nav aria-label="Main" className="hidden items-center gap-7 text-[0.8rem] font-medium tracking-[0.12em] uppercase lg:flex">
            {NAV.map((item) => (
              <SiteLink key={item.href} href={item.href} className="link-line py-1" aria-current={isCurrent(pathname, item.href) ? "page" : undefined}>
                {item.label}
              </SiteLink>
            ))}
          </nav>

          <button
            type="button"
            className="burger -ml-2 flex h-11 w-11 flex-col items-center justify-center gap-[4px] rounded-full lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
          >
            <span className="block h-[1.6px] w-[22px] rounded-full bg-current" />
            <span className="block h-[1.6px] w-[22px] rounded-full bg-current" />
            <span className="block h-[1.6px] w-[22px] rounded-full bg-current" />
          </button>

          {/* The client's logo. Over a photo its black parts turn white
              (logo-light); on the solid header it shows as sent. The two
              cross-fade with the header background. Both come in
              several widths (lib/logo.ts); sizes is the
              shown width at h-10 / h-12 / h-14 (600:209), so a phone takes
              the 360 px file and a laptop the 180 px one. */}
          <SiteLink href="/" className="relative block justify-self-center" aria-label={`${brand}, home`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-color.webp"
              srcSet={logoSrcSet("logo-color")}
              sizes={LOGO_SIZES}
              alt=""
              width={600}
              height={209}
              decoding="async"
              className={`h-10 w-auto transition-opacity duration-500 sm:h-12 lg:h-14 ${solid ? "opacity-100" : "opacity-0"}`}
            />
            {overlay && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/brand/logo-light.webp"
                srcSet={logoSrcSet("logo-light")}
                sizes={LOGO_SIZES}
                alt=""
                width={600}
                height={209}
                decoding="async"
                aria-hidden="true"
                className={`absolute inset-0 h-full w-auto drop-shadow-[0_1px_8px_rgba(0,0,0,0.35)] transition-opacity duration-500 ${solid ? "opacity-0" : "opacity-100"}`}
              />
            )}
          </SiteLink>

          {/* Call shows its label as before. Enquire is a round WhatsApp
              button that opens into a pill on hover (or keyboard focus) and
              its "Enquire" label slides in; its aria-label names it for
              screen readers and touch screens. */}
          {/* 6 px between the buttons below 360 px: the header's three columns are 2 px too wide at 320 px otherwise. */}
          <div className="flex items-center justify-end gap-1.5 min-[360px]:gap-2 sm:gap-2.5">
            {phoneHref && (
              <a
                href={phoneHref}
                aria-label="Call the showroom"
                className={`btn flex h-10 w-10 items-center justify-center gap-2 rounded-full border text-[0.78rem] font-medium tracking-[0.1em] uppercase sm:w-auto sm:px-4 ${
                  solid ? "border-ink/15 hover:border-ink hover:bg-ink hover:text-ivory" : "border-white/40 hover:border-white hover:bg-white hover:text-ink"
                }`}
              >
                <PhoneIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Call</span>
              </a>
            )}
            {/* On phones the fixed WhatsApp button does this job. */}
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener"
                aria-label="Enquire"
                className="hdr-pill btn hidden h-10 min-w-10 items-center rounded-full border border-transparent bg-terracotta px-[calc(0.75rem-1px)] text-[0.78rem] font-medium tracking-[0.1em] text-white uppercase hover:bg-terracotta-dark sm:flex"
              >
                {/* Padding, icon and height are all in rem (the page scales
                    rem up on wide screens), so at rest it is an exact circle:
                    2 × (0.75rem − 1px) + 1rem + 2px border = 2.5rem = h-10. */}
                <WhatsAppIcon className="h-4 w-4 shrink-0" />
                <HoverLabel>Enquire</HoverLabel>
              </a>
            )}
          </div>
        </div>
      </header>

      <div
        id="mobile-menu"
        data-open={open}
        aria-hidden={!open}
        className={`menu-panel fixed inset-x-0 top-16 bottom-0 z-40 flex flex-col bg-ivory text-ink lg:hidden ${
          open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-4 opacity-0"
        }`}
      >
        <p className="menu-item px-6 pt-8 text-[0.7rem] font-semibold tracking-[0.24em] text-terracotta uppercase" style={item(0, open)}>
          Menu
        </p>
        <nav aria-label="Mobile" className="flex flex-col px-6 pt-3">
          {NAV.map((link, i) => (
            <SiteLink
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              tabIndex={open ? 0 : -1}
              aria-current={isCurrent(pathname, link.href) ? "page" : undefined}
              className="menu-item group flex items-center justify-between border-b border-ink/10 py-5 text-[1.75rem] leading-none font-medium"
              style={item(i + 1, open)}
            >
              {link.label}
              <ArrowRightIcon className="h-5 w-5 text-ink/40 transition-transform duration-300 group-active:translate-x-1" />
            </SiteLink>
          ))}
        </nav>

        <div className="menu-item mt-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]" style={item(NAV.length + 1, open)}>
          <div className="grid grid-cols-2 gap-3">
            {phoneHref && (
              <a href={phoneHref} tabIndex={open ? 0 : -1} className="btn flex h-14 items-center justify-center gap-2 rounded-2xl border border-ink/15 text-[0.85rem] font-medium">
                <PhoneIcon className="h-5 w-5" />
                Call
              </a>
            )}
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener"
                tabIndex={open ? 0 : -1}
                className="btn flex h-14 items-center justify-center gap-2 rounded-2xl bg-terracotta text-[0.85rem] font-medium text-white"
              >
                <WhatsAppIcon className="h-5 w-5" />
                Enquire
              </a>
            )}
          </div>
          <p className="mt-5 text-center text-[0.82rem] leading-relaxed text-muted">{address}</p>
        </div>
      </div>
    </>
  );
}

// Label that takes no width until its button is hovered or focused
// (see .hdr-label in globals.css).
function HoverLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="hdr-label" aria-hidden="true">
      <span>
        <span>{children}</span>
      </span>
    </span>
  );
}

function item(i: number, open: boolean): CSSProperties {
  return {
    ["--i" as string]: i,
    opacity: open ? 1 : 0,
    transform: open ? "none" : "translate3d(0, 14px, 0)",
  };
}
