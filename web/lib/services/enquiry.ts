import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import { BUYER_TYPES, type Business, type Lead, type LeadSource } from "@/lib/data/types";
import { TooMany } from "@/lib/errors";
import { day, money } from "@/lib/format";
import { indiaDay } from "@/lib/time";
import { findKnown, newLeadSchema } from "./leads";

/** How people say they found the shop, and the source we note. */
export const FOUND = {
  instagram: "Instagram", google: "Google", referral: "Someone told me", whatsapp: "WhatsApp", website: "Your website", other: "Somewhere else",
} as const;
export const OTHER_PRODUCT = "Something else";
/** More than this in an hour for one shop is a flood, not customers. */
export const ENQUIRIES_PER_HOUR = 60;

const blank = (v: unknown) => (v === "" || v === undefined ? null : v);
export const enquirySchema = z.object({
  slug: z.string(),
  code: z.string().trim().toUpperCase().max(20).optional().catch(undefined),
  /** A customer's referral code, from ?r= on the form's address. A wrong one is ignored. */
  ref: z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{6}$/).optional().catch(undefined),
  marketing_ok: z.boolean().default(false).catch(false),
  name: z.string().trim().min(1, "Enter your name").max(160),
  email: z.string().max(200).default(""),
  phone: z.string().max(40).default(""),
  product: z.string().trim().min(1, "Choose what you want").max(120),
  quantity: z.preprocess(blank, z.coerce.number("Enter how many you want").int("Enter a whole number").min(1, "Enter 1 or more").max(100_000, "Call us for an order that big").nullable()),
  needed_by: z.preprocess(blank, z.iso.date("Choose a date").nullable()),
  details: z.string().trim().max(500, "Keep this under 500 characters").default(""),
  found: z.enum(Object.keys(FOUND) as (keyof typeof FOUND)[], "Choose how you found us"),
  buyer_type: z.preprocess(blank, z.enum(BUYER_TYPES).nullable()),
  /** People never see this field. Only programs fill it in. */
  fax_number: z.string().max(500).default(""),
});
export type Enquiry = z.output<typeof enquirySchema>;

export const isSpam = (e: Enquiry) => e.fax_number.trim() !== "";

/** Order value from the shop's own price list, or 0 when we can't know it. */
export const listValue = (business: Business, product: string, quantity: number | null) =>
  Math.round((business.products.find((p) => p.name === product)?.price ?? 0) * (quantity ?? 1));

/** Saves what someone sent through the public form. A person we already know gets a new line on their timeline instead of a second entry. */
export async function takeEnquiry(db: Db, business: Business, e: Enquiry, now = new Date()): Promise<{ lead: Lead; isNew: boolean }> {
  const product = business.products.some((p) => p.name === e.product) ? e.product : OTHER_PRODUCT;
  const input = newLeadSchema.parse({
    name: e.name, email: e.email, phone: e.phone, source: (e.found === "other" ? "website" : e.found) satisfies LeadSource,
    interest: product === OTHER_PRODUCT ? e.details.slice(0, 200) : product, est_value: listValue(business, product, e.quantity), buyer_type: e.buyer_type,
  });
  const hourAgo = new Date(now.getTime() - 3_600_000).toISOString();
  const [recent, [known], campaigns, [referral]] = await Promise.all([
    db.list("leads", { eq: { origin: "landing_page", is_demo: false }, gte: { created_at: hourAgo }, limit: ENQUIRIES_PER_HOUR }), findKnown(db, [input]), db.list("campaigns"),
    e.ref ? db.list("referral_codes", { eq: { code: e.ref } }) : Promise.resolve([]),
  ]);
  const referrer = referral ? await db.get("leads", referral.lead_id) : null;
  if (recent.length >= ENQUIRIES_PER_HOUR) throw new TooMany("This form is very busy right now. Please try again in an hour.");
  const campaign = e.code ? campaigns.find((c) => c.code === e.code && c.status !== "draft") : undefined;

  const said = [
    `${e.quantity ? `${e.quantity} × ` : ""}${product}`, e.needed_by && `needed by ${day(e.needed_by)}${e.needed_by < indiaDay(now) ? " (already past)" : ""}`,
    input.est_value > 0 && `${money(input.est_value)} at list price`, campaign && `from the campaign ${campaign.name}`, referrer && `sent by ${referrer.name}`, e.found === "other" && "found you somewhere else",
    e.marketing_ok && "agreed to offers and reminders",
  ].filter(Boolean).join(", ");
  const body = `${said}.${e.details ? `\n"${e.details}"` : ""}`;

  if (known) {
    // Nothing they typed may change what the shop already has on this person. Anyone could type that number.
    await db.insert("lead_activities", [{ lead_id: known.id, type: "quote_requested", channel: "website", body: `Filled in your enquiry form again: ${body}`, occurred_at: now.toISOString() }]);
    return { lead: known, isNew: false };
  }
  const [lead] = await db.insert("leads", [{ ...input, campaign_id: campaign?.id ?? null, origin: "landing_page", referred_by: referrer?.id ?? null, marketing_ok: e.marketing_ok }]);
  await db.insert("lead_activities", [{ lead_id: lead.id, type: "created", channel: "website", body: `Filled in your enquiry form: ${body}`, occurred_at: now.toISOString() }]);
  return { lead, isNew: true };
}
