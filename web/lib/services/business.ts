import { z } from "zod";
import { DEFAULT_SCORING_RULES, generateDemoData, IMPOSTER } from "@/lib/data/generator";
import { MAX_COLOURS } from "@/lib/colours";
import type { BusinessStore } from "@/lib/data/provider";
import { INSERT_ORDER, LANGUAGES } from "@/lib/data/types";

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);

export const businessSchema = z.object({
  name: text(120).min(1, "Enter your business name"),
  website: z
    .union([z.literal(""), z.url({ protocol: /^https?$/, error: "Enter a full link, like https://example.com" })])
    .transform((v) => v || null),
  city: text(80),
  audience: text(600).min(1, "Describe who buys from you"),
  tone: text(300).min(1, "Describe how your brand sounds"),
  voice_examples: text(1500),
  language: z.enum(LANGUAGES, "Choose a language").default("english"),
  brand_colours: z.array(z.string().regex(/^#[0-9a-f]{6}$/i, "Use six-digit colour codes, like #e0146c").toLowerCase()).max(MAX_COLOURS, `Add up to ${MAX_COLOURS} colours`).transform((c) => [...new Set(c)]).default([]),
  keep_chat_text: z.boolean().default(false),
  review_url: z.union([z.literal(""), z.url("Enter the full link, starting with https://").startsWith("https://", "Enter the full link, starting with https://").max(500)]).default("").transform((v) => v || null),
  whatsapp_number_id: z.union([z.literal(""), z.string().trim().regex(/^[0-9]{5,20}$/, "Enter the phone number ID from WhatsApp Manager: digits only")]).default("").transform((v) => v || null),
  upi_id: z.union([z.literal(""), z.string().trim().regex(/^[A-Za-z0-9._-]{2,255}@[A-Za-z][A-Za-z0-9.]{1,63}$/, "Enter a UPI ID like yourshop@okbank")]).default("").transform((v) => v || null),
  products: z
    .array(z.object({
      id: z.uuid().optional(),
      name: text(80).min(1, "Name every product or remove the row"),
      price: z.coerce.number<string | number>("Enter a price").min(0, "A price cannot be negative"),
      unit: text(40),
    }))
    .min(1, "Add at least one product")
    .max(30, "Add up to 30 products")
    .refine((list) => new Set(list.map((p) => p.name.toLowerCase())).size === list.length, "Give every product its own name"),
});
export type BusinessForm = z.input<typeof businessSchema>;

/** Creates or updates the profile. New businesses also get the default engagement points. */
export async function saveBusiness(store: BusinessStore, input: z.output<typeof businessSchema>) {
  const existing = await store.find();
  const business = await store.save({ ...input, is_demo: existing?.is_demo ?? false });
  if (!existing) await store.db(business.id).insert("scoring_rules", DEFAULT_SCORING_RULES);
  return business;
}

/** Fills a brand-new account with the sample business and a month of demo activity. */
export async function createSampleBusiness(store: BusinessStore, now = new Date()) {
  if (await store.find()) throw new Error("This account already has a business profile.");
  const business = await store.save(IMPOSTER);
  const db = store.db(business.id);
  const data = generateDemoData({ businessId: business.id, now, uniqueIds: true, products: business.products });
  try {
    for (const table of INSERT_ORDER) await db.insert(table, data[table]);
  } catch (error) {
    await store.remove(); // Never leave a half-filled account behind.
    throw error;
  }
  return business;
}
