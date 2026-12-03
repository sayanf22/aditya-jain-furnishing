// Enquiry form rules, shared by the form (instant feedback in the browser)
// and the server handler (the real check). No server-only code here.
// Wording and options: the client's copy document, section 10 "Contact & Enquiry" (24 Nov 2026).

/**
 * "Type of Enquiry". `business`: stored as B2B (everything else as B2C), so the dashboard's
 * Home / Business split and older enquiries keep working. `asks`: the extra optional field that
 * opens under the choice: the firm's name, or (for Other) a few words about their business.
 */
export const ENQUIRY_TYPES = [
  { key: "homeowner", label: "Homeowner", business: false, asks: null },
  { key: "interior-designer", label: "Interior Designer", business: true, asks: "firm" },
  { key: "architect", label: "Architect", business: true, asks: "firm" },
  { key: "business", label: "Furniture Manufacturer / Business", business: true, asks: "firm" },
  { key: "wholesaler", label: "Wholesaler / Bulk Buyer", business: true, asks: "firm" },
  { key: "project", label: "Residential / Commercial Project", business: true, asks: "firm" },
  { key: "other", label: "Other", business: false, asks: "about" },
] as const;
export type EnquiryTypeKey = (typeof ENQUIRY_TYPES)[number]["key"];

/** "Interested In": one choice; "Multiple Categories" and "Other" cover the rest. */
export const INTERESTS = [
  { key: "upholstery-fabrics", label: "Upholstery Fabrics" },
  { key: "leatherite", label: "Leatherite" },
  { key: "curtains", label: "Curtains" },
  { key: "blackout-dimout", label: "Blackout & Dimout Curtains" },
  { key: "sheer", label: "Sheer Curtains" },
  { key: "blinds", label: "Blinds" },
  { key: "carpets", label: "Carpets" },
  { key: "mats", label: "Mats" },
  { key: "wallpapers", label: "Wallpapers" },
  { key: "cushions", label: "Cushions" },
  { key: "laces-borders", label: "Laces & Borders" },
  { key: "multiple", label: "Multiple Categories" },
  { key: "other", label: "Other" },
] as const;
export type InterestKey = (typeof INTERESTS)[number]["key"];

export const enquiryTypeOf = (key: unknown) => ENQUIRY_TYPES.find((t) => t.key === key) ?? null;
export const interestOf = (key: unknown) => INTERESTS.find((i) => i.key === key) ?? null;

export type EnquiryInput = {
  enquiryType: EnquiryTypeKey;
  name: string;
  phone: string;
  company?: string;
  interest?: string;
  message?: string;
  source?: string;
  website?: string;
  turnstileToken?: string;
  /** Milliseconds between the form appearing and being sent; a script is faster than a person. */
  elapsed?: number;
};

export type FieldErrors = Partial<Record<"enquiryType" | "name" | "phone" | "company" | "interest" | "message", string>>;

export const LIMITS = { name: 80, company: 200, message: 1000, source: 40, body: 8 * 1024 };

/** Normalises an Indian mobile number to +91XXXXXXXXXX, or returns null. */
export function normalisePhone(raw: string): string | null {
  let digits = raw.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

export function validateEnquiry(input: Partial<EnquiryInput>): { errors: FieldErrors; phone: string | null } {
  const errors: FieldErrors = {};
  if (!enquiryTypeOf(input.enquiryType)) errors.enquiryType = "Please choose the type of enquiry.";
  const name = (input.name ?? "").trim();
  if (name.length < 2) errors.name = "Please enter your name.";
  else if (name.length > LIMITS.name) errors.name = `Please keep the name under ${LIMITS.name} characters.`;
  const phone = normalisePhone(input.phone ?? "");
  if (!phone) errors.phone = "Please enter a 10-digit mobile number.";
  if ((input.company ?? "").trim().length > LIMITS.company) errors.company = `Please keep this under ${LIMITS.company} characters.`;
  if (input.interest && !interestOf(input.interest)) errors.interest = "Please choose from the list.";
  if ((input.message ?? "").trim().length > LIMITS.message) errors.message = `Please keep the message under ${LIMITS.message} characters.`;
  return { errors, phone };
}
