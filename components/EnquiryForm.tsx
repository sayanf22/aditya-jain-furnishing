"use client";

// Enquiry form. Wording and options: the client's copy document, section 10 "Contact & Enquiry"
// (24 Nov 2026). "Type of Enquiry" and "Interested In" are fixed lists (lib/enquiry-rules.ts);
// business types open the firm-name field and are stored as B2B. Saved to D1 and shown in the
// dashboard. The visitor gets a confirmation on this page only; the showroom's chosen people are
// emailed by the server. The same checks run here (instant feedback) and on the server.
import Script from "next/script";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ENQUIRY_TYPES, INTERESTS, enquiryTypeOf, validateEnquiry, type EnquiryTypeKey, type FieldErrors } from "@/lib/enquiry-rules";
import { CheckIcon, SendIcon } from "./icons";

type Props = { source: string; whatsappHref: string | null };

type State = "idle" | "sending" | "sent" | "error";

// Cloudflare Turnstile bot check. Shown only when a site key is set at build time
// (NEXT_PUBLIC_TURNSTILE_SITE_KEY); set TURNSTILE_SECRET on the Worker at the same time.
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

declare global {
  interface Window {
    turnstile?: { reset: (widget?: string | HTMLElement) => void };
  }
}

const SELECT =
  "field appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%235e554c%22 stroke-width=%221.8%22 stroke-linecap=%22round%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:1.1rem] bg-[right_1rem_center] bg-no-repeat pr-10";

export function EnquiryForm({ source, whatsappHref }: Props) {
  const [enquiryType, setEnquiryType] = useState<EnquiryTypeKey | "">("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [state, setState] = useState<State>("idle");
  const [problem, setProblem] = useState("");
  // When the form appeared: the server ignores sends that are faster than a person can type.
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  // Turnstile reads data-size when its script renders the widget, which happens after this runs
  // (the script loads lazily). Flexible needs 300px; narrower forms get the 150px compact widget.
  const turnstileBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = turnstileBox.current;
    if (box) box.dataset.size = box.clientWidth >= 300 ? "flexible" : "compact";
  }, []);
  // The extra optional field under "Type of Enquiry": the firm's name, or (for Other) about their business.
  const asks = enquiryTypeOf(enquiryType)?.asks ?? null;
  // Keeps the last label while the field closes, so the text does not change mid-animation.
  const [shownAsks, setShownAsks] = useState<"firm" | "about">("firm");
  if (asks && asks !== shownAsks) setShownAsks(asks);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const input = {
      enquiryType: String(form.get("enquiryType") ?? "") as EnquiryTypeKey,
      name: String(form.get("name") ?? ""),
      phone: String(form.get("phone") ?? ""),
      company: asks ? String(form.get("company") ?? "") : "",
      interest: String(form.get("interest") ?? ""),
      message: String(form.get("message") ?? ""),
      website: String(form.get("website") ?? ""),
      source,
      elapsed: Math.max(0, Math.round(Date.now() - shownAt.current)),
      ...(TURNSTILE_SITE_KEY ? { turnstileToken: String(form.get("cf-turnstile-response") ?? "") } : {}),
    };
    const check = validateEnquiry(input);
    setErrors(check.errors);
    if (Object.keys(check.errors).length > 0) {
      const first = Object.keys(check.errors)[0];
      e.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    if (TURNSTILE_SITE_KEY && !input.turnstileToken) {
      setProblem("Please wait a moment for the security check to finish, then send again.");
      setState("error");
      return;
    }
    setState("sending");
    setProblem("");
    try {
      const res = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; fields?: FieldErrors };
      if (!res.ok) {
        if (body.fields) setErrors(body.fields);
        setProblem(body.error ?? "Something went wrong. Please try again.");
        setState("error");
        window.turnstile?.reset(); // a check can be used once
        return;
      }
      setState("sent");
    } catch {
      setProblem("Couldn't send right now. Please check your connection and try again.");
      setState("error");
      window.turnstile?.reset();
    }
  }

  if (state === "sent") {
    return (
      <div className="look-panel-in flex min-h-[26rem] flex-col items-center justify-center rounded-[1.75rem] bg-white p-8 text-center shadow-[0_24px_60px_-40px_rgba(20,20,20,0.45)]" role="status">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-terracotta text-white">
          <CheckIcon className="h-8 w-8" />
        </span>
        <p className="mt-6 text-[1.4rem] leading-snug font-medium">Thank You for Your Enquiry</p>
        <p className="mt-3 max-w-sm text-[0.95rem] leading-relaxed text-muted">
          Thank you for contacting Delta Furnishings. We look forward to assisting you with your furnishing requirements.
        </p>
        {whatsappHref && (
          <a href={whatsappHref} target="_blank" rel="noopener" className="link-line mt-6 text-[0.85rem] font-semibold tracking-[0.08em] text-terracotta uppercase">
            Or message us
          </a>
        )}
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      // Phones: straight on the sand panel (white fields), so the fields and the 300px security
      // check get the full width. From 640px: a white card.
      className="min-w-0 sm:rounded-[1.75rem] sm:bg-white sm:p-8 sm:shadow-[0_24px_60px_-40px_rgba(20,20,20,0.45)] lg:grid lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] lg:gap-14 lg:p-12 xl:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] xl:gap-20"
      aria-labelledby="enquiry-form-title"
      aria-describedby={problem ? "enquiry-problem" : "enquiry-form-intro"}
    >
      {/* Heading: above the fields on phones and tablets, beside them on desktops. */}
      <div className="lg:self-start">
        <h2 id="enquiry-form-title" className="text-[1.4rem] leading-[1.2] font-medium tracking-[-0.01em] text-balance sm:text-[1.7rem] lg:text-[2rem]">
          Let’s Discuss Your Furnishing Requirements
        </h2>
        {/* Phones keep just the heading: less to read before the fields. */}
        <p id="enquiry-form-intro" className="mt-4 hidden max-w-xl text-[0.95rem] leading-relaxed text-ink-soft sm:block">
          Whether you need upholstery fabrics, curtains, blinds or materials for a larger project, share your requirements with us.
        </p>
      </div>

      <div className="mt-7 min-w-0 lg:mt-0">
      <Group n={1} title="Your enquiry">
        <div className="sm:col-span-2">
          <Field label="Type of Enquiry" hint="Please select the option that best describes your enquiry." error={errors.enquiryType} htmlFor="eq-type">
            <select
              id="eq-type"
              name="enquiryType"
              className={SELECT}
              value={enquiryType}
              onChange={(e) => setEnquiryType(e.target.value as EnquiryTypeKey)}
              aria-invalid={Boolean(errors.enquiryType)}
              aria-describedby="eq-type-hint"
              required
            >
              <option value="" disabled>
                Choose one
              </option>
              {ENQUIRY_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>

          {/* Optional extra field: the firm's name for designers, architects, businesses and projects;
              a few words about their business for "Other". Opens smoothly below the dropdown and
              takes no space when closed. */}
          <div className={`grid transition-[grid-template-rows,opacity] duration-500 ease-[var(--ease-out-soft)] ${asks ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
            <div className="min-h-0 overflow-hidden">
              <div className="pt-4">
                {shownAsks === "about" ? (
                  <Field label="Tell us about your business (optional)" hint="For example, what you do and what you are looking for." error={errors.company} htmlFor="eq-company">
                    <textarea
                      id="eq-company"
                      name="company"
                      rows={2}
                      maxLength={200}
                      className="field resize-none"
                      aria-describedby="eq-company-hint"
                      tabIndex={asks ? 0 : -1}
                      aria-hidden={!asks}
                    />
                  </Field>
                ) : (
                  <Field label="Firm or company name (optional)" error={errors.company} htmlFor="eq-company">
                    <input id="eq-company" name="company" className="field" autoComplete="organization" maxLength={100} tabIndex={asks ? 0 : -1} aria-hidden={!asks} />
                  </Field>
                )}
              </div>
            </div>
          </div>
        </div>

        <Field label="Interested In" hint="Select the furnishing categories you are interested in." error={errors.interest} htmlFor="eq-interest" wide>
          <select id="eq-interest" name="interest" defaultValue="" className={SELECT} aria-describedby="eq-interest-hint" aria-invalid={Boolean(errors.interest)}>
            <option value="">Choose one (optional)</option>
            {INTERESTS.map((i) => (
              <option key={i.key} value={i.key}>
                {i.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Tell Us About Your Requirements"
          hint="Share details such as the product type, quantity, preferred material or project requirements to help us understand your needs."
          error={errors.message}
          htmlFor="eq-message"
          wide
        >
          <textarea
            id="eq-message"
            name="message"
            rows={4}
            maxLength={1000}
            className="field resize-none"
            placeholder="Optional"
            aria-describedby="eq-message-hint"
            aria-invalid={Boolean(errors.message)}
          />
        </Field>
      </Group>

      <Group n={2} title="Your details">
        <Field label="Your name" error={errors.name} htmlFor="eq-name">
          <input id="eq-name" name="name" className="field" autoComplete="name" maxLength={80} aria-invalid={Boolean(errors.name)} required />
        </Field>
        <Field label="Mobile number" error={errors.phone} htmlFor="eq-phone">
          <input
            id="eq-phone"
            name="phone"
            className="field"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="10-digit mobile"
            maxLength={16}
            aria-invalid={Boolean(errors.phone)}
            required
          />
        </Field>

        {/* Hidden from people; bots fill it in and are ignored. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
      </Group>

      {TURNSTILE_SITE_KEY && (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="lazyOnload" />
          {/* "flexible" fills the form's width (at least 300px); where the form is narrower than
              that (very small phones) the compact widget is used instead, so nothing sticks out. */}
          <div ref={turnstileBox} className="cf-turnstile mt-6 max-w-full" data-sitekey={TURNSTILE_SITE_KEY} />
        </>
      )}

      {problem && (
        <p id="enquiry-problem" role="alert" className="mt-4 rounded-xl bg-[#c40000]/8 px-4 py-3 text-[0.88rem] text-[#9a0000]">
          {problem}
        </p>
      )}

      <p className="mt-6 text-[0.85rem] leading-relaxed text-muted">Submit your details and requirements, and our team will get in touch with you.</p>
      <button
        type="submit"
        disabled={state === "sending"}
        className="btn mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-terracotta text-[0.9rem] font-medium text-white hover:bg-terracotta-dark disabled:cursor-wait disabled:opacity-70"
      >
        <SendIcon className="h-4 w-4" />
        {state === "sending" ? "Sending…" : "Send Enquiry"}
      </button>
      </div>
    </form>
  );
}

/** One part of the form: a numbered heading, then its fields (two across from 640px). */
function Group({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <fieldset className={`min-w-0 ${n > 1 ? "mt-8 border-t border-ink/10 pt-7" : ""}`}>
      <legend className="float-left mb-5 flex w-full items-center gap-3 text-[0.72rem] font-semibold tracking-[0.18em] text-ink uppercase">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-terracotta text-[0.78rem] tracking-normal text-white" aria-hidden="true">
          {n}
        </span>
        {title}
      </legend>
      <div className="clear-left grid gap-4 sm:grid-cols-2 sm:gap-5">{children}</div>
    </fieldset>
  );
}

function Field({ label, hint, error, htmlFor, wide, children }: { label: string; hint?: string; error?: string; htmlFor: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={htmlFor} className="block text-[0.78rem] font-semibold tracking-[0.06em] text-ink-soft">
        {label}
      </label>
      {/* Hints are left out on phones (less to read); the label says what is needed. */}
      {hint && (
        <p id={`${htmlFor}-hint`} className="mt-1 mb-2 hidden text-[0.8rem] leading-snug text-muted sm:block">
          {hint}
        </p>
      )}
      <span className={`block h-2 ${hint ? "sm:hidden" : ""}`} aria-hidden="true" />
      {children}
      {error && (
        <p className="mt-1.5 text-[0.8rem] text-[#b00000]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
