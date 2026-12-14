import type { Business } from "@/lib/data/types";

const PRICE = /(?:₹|\brs\.?|\binr)\s*([\d,]+(?:\.\d+)?)/gi;
const TRACKING = /\b(we|i)('ve| have)? (saw|noticed|seen|spotted)\b|\byou (opened|clicked|viewed|visited|spent)\b/i;
const EVIDENCE = /\b(data|stud(y|ies)|research|surveys?|statistics|science|experts?)( has| have)? (shows?|shown|says?|proves?|proven|suggests?|finds?|found|agree)\b|\baccording to\b/i;
const DELIVERY = /\b(quick|fast|rapid|same[- ]day|next[- ]day|overnight|express) (turn(around)?s?|deliver(y|ies)|shipping|printing|dispatch)\b/i;
const SPAN = String.raw`(?:\d+|an?|one|two|three|four|five|six|seven|a few)(?:\s*(?:-|–|to)\s*\d+)?\s+(?:(?:business|working)\s+)?(?:hours?|days?|weeks?)\b`;
/** A promised time in numbers: "ships within 3-5 days", "5 working days", "ready in a week". */
const DELIVERY_TIME = new RegExp(String.raw`\b\d+\s+(?:business|working)\s+days?\b|\b(?:ship|deliver|arriv|dispatch|print|turnaround|ready|reach you|at your door|in your hands)\w*\b[^.!?\n]{0,40}\b(?:in|within|takes?|is)\s+(?:about\s+|around\s+|just\s+|only\s+)?${SPAN}`, "i");
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

export type ProseRules = { prices: number[]; samples?: string };

/**
 * Rules every piece of AI writing must pass before a person sees it: no invented
 * prices, discounts, evidence or delivery times, blanks, links, copied sample lines or talk of tracking.
 * Returns what is wrong as the rest of a sentence ("has a placeholder..."), or null.
 */
export function proseProblem(text: string, { prices, samples = "" }: ProseRules): string | null {
  if (/\[[^\]]+\]|\{\{?[^}]+\}|<[a-z][^>]*>/i.test(text)) return "has a placeholder or markup. Write finished plain text.";
  const copied = samples.split(/\n|(?<=[.!?])\s+/).map(plain).filter((l) => l.split(" ").length >= 3).find((l) => plain(text).includes(l));
  if (copied) return `copies a sample line ("${copied}"). Keep the tone but write new words.`;
  if (TRACKING.test(text)) return "mentions watching what people did online. Remove that.";
  if (EVIDENCE.test(text)) return "claims evidence nobody gave you. Remove the claim.";
  if (DELIVERY.test(text) || DELIVERY_TIME.test(text)) return "promises a delivery time the business has not agreed to. Remove it.";
  if (/https?:|www\./i.test(text)) return "contains a link. Do not include links.";
  if (/\d\s*(%|percent)|\bdiscount|(?<!-|feel )\bfree\b(?!-)|\bgiveaway/i.test(text)) return "offers a discount or something free that the business has not agreed to. Remove it.";
  for (const [found, amount] of text.matchAll(PRICE)) {
    if (!prices.includes(Number(amount.replaceAll(",", "")))) return `mentions ${found.trim()}, which is not one of the given prices.`;
  }
  return null;
}

/** Every number in a text, with commas removed. */
export const numbers = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replaceAll(",", "")));

/** What every writing prompt starts with. */
export const brandVoice = (business: Business) => [
  `The business is ${business.name}, a small business in ${business.city}.`,
  `Customers: ${business.audience}`,
  `Tone: ${business.tone}`,
  business.voice_examples && `Sample lines, to show the tone only. Never reuse their words:\n${business.voice_examples}`,
  `Products and prices in rupees: ${JSON.stringify(business.products)}`,
  "Use only the facts and prices given. Never invent discounts, offers, free items, deadlines, delivery times, reviews, results, links or names. Write prices like ₹1,299.",
  "Never claim what customers said or did unless it is in the facts.",
].filter(Boolean).join("\n");

export const proseRules = (business: Business): ProseRules => ({ prices: business.products.map((p) => p.price), samples: business.voice_examples });
