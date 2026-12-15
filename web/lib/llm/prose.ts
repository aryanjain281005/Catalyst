import type { Business } from "@/lib/data/types";
import type { Language } from "@/lib/data/types";
import { answersRule, spans, withoutProven, type Answer } from "./answers";
import { hindiProblem, languageProblem, languageRule } from "./language";
import { quantities } from "./numbers";

const TRACKING = /\b(we|i)('ve| have)? (saw|noticed|seen|spotted)\b|\byou (opened|clicked|viewed|visited|spent)\b/i;
const EVIDENCE = /\b(data|stud(y|ies)|research|surveys?|statistics|science|experts?)( has| have)? (shows?|shown|says?|proves?|proven|suggests?|finds?|found|agree)\b|\baccording to\b/i;
const DELIVERY = /\b(quick|fast|rapid|same[- ]day|next[- ]day|overnight|express) (turn(around)?s?|deliver(y|ies)|shipping|printing|dispatch)\b/i;
const SPAN = String.raw`(?:\d+|an?|one|two|three|four|five|six|seven|a few)(?:\s*(?:-|–|to)\s*\d+)?\s+(?:(?:business|working)\s+)?(?:hours?|days?|weeks?)\b`;
/** A promised time in numbers: "ships within 3-5 days", "5 working days", "ready in a week". */
const DELIVERY_TIME = new RegExp(String.raw`\b\d+\s+(?:business|working)\s+days?\b|\b(?:ship|deliver|arriv|dispatch|print|turnaround|ready|reach you|at your door|in your hands)\w*\b[^.!?\n]{0,40}\b(?:in|within|takes?|is)\s+(?:about\s+|around\s+|just\s+|only\s+)?${SPAN}`, "i");
const SOON = new RegExp(String.raw`\b(?:in|within|under)\s+(?:about\s+|around\s+|just\s+|only\s+|as little as\s+)?${SPAN}|\bby\s+(?:today|tonight|tomorrow|the weekend|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b|\bsame[- ]day\b|\b24 ?\/ ?7\b`, "i");
const FULFIL = /\b(ship|deliver|arriv|dispatch|print|poster|turnaround|ready|order|doorstep|hands|yours|get (it|them|your)|have (it|them|your))/i;
/** The customer's own date, or a plain "let me know by Friday". */
const THEIR_DATE = /\b(fest|event|exam|birthday|wedding|anniversary|party|opening|launch|season|semester|let (us|me) know|reply|tell (us|me)|check in|talk|chat|call)\b/i;
/** A time promise, judged one sentence at a time: "your fest is in two weeks" is fine, "your posters in two weeks" is not. */
const promisesTime = (text: string) => text.split(/(?<=[.!?])\s+|\n/).some((s) => SOON.test(s) && (FULFIL.test(s) || !THEIR_DATE.test(s)));
/** Says how long something takes without "in" or "within": "Delivery: 2 days". */
const statesTime = (text: string) => text.split(/(?<=[.!?।])\s+|\n/).some((s) => spans(s).length > 0 && /deliver|shipp|dispatch|arriv|courier|turnaround|डिल[िी]वर|पहुंच/i.test(s) && !THEIR_DATE.test(s));
/** Ways to pay, refunds and guarantees are the owner's to promise. */
const TERMS = /\b(cash on delivery|cod|emi|no[- ]cost emi|pay later|refund(s|ed|able)?|money[- ]back|guarantee[ds]?|warranty|free returns?|replacements?)\b|(?:\d+\s?%|\bhalf|\bfull|\baa?dha|आधा)\s+(?:payment\s+|amount\s+)?(?:in\s+|as\s+)?(?:advance|upfront|एडवांस)|\b(?:upi|gpay|google pay|phonepe|paytm|net ?banking|credit cards?)\b/i;
const OFFER = /\d\s*(%|percent)|\bdiscount|(?<!-|feel )\bfree\b(?!-)|\bgiveaway|\bcash\s?back\b|\bbogo\b|\bbuy (one|1|two|2)\b[^.!?]{0,12}\bget\b|\b1\s?\+\s?1\b|\bcomplimentary\b|\bon the house\b|\b(no|without) (extra|additional) (cost|charge)/i;
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

export type ProseRules = { prices: number[]; samples?: string; language?: Language; /** Names that may stay in Latin letters in a Hindi text. */ names?: string[]; /** What the owner has told customers, which may be repeated. */ answers?: Answer[] };

/** A business with its saved answers. See `withAnswers`. */
export type Shop = Business & { answers?: Answer[] };

/**
 * Rules every piece of AI writing must pass before a person sees it: no invented
 * prices, discounts, evidence or delivery times, blanks, links, copied sample lines or talk of tracking.
 * Returns what is wrong as the rest of a sentence ("has a placeholder..."), or null.
 */
export function proseProblem(text: string, { prices, samples = "", language = "english", names = [], answers = [] }: ProseRules): string | null {
  const wrong = languageProblem(text, language, names);
  if (wrong) return wrong;
  if (/\[[^\]]+\]|\{\{?[^}]+\}|<[a-z][^>]*>/i.test(text)) return "has a placeholder or markup. Write finished plain text.";
  const copied = samples.split(/\n|(?<=[.!?।])\s+/).map(plain).filter((l) => l.split(" ").length >= 3).find((l) => plain(text).includes(l));
  if (copied) return `copies a sample line ("${copied}"). Keep the tone but write new words.`;
  if (TRACKING.test(text)) return "mentions watching what people did online. Remove that.";
  if (EVIDENCE.test(text)) return "claims evidence nobody gave you. Remove the claim.";
  if (/https?:|www\./i.test(text)) return "contains a link. Do not include links.";
  // Saved answers prove some times and terms. The rest of the text must stand without them.
  const rest = withoutProven(text, answers);
  if (DELIVERY.test(rest) || DELIVERY_TIME.test(rest) || promisesTime(rest) || statesTime(rest)) {
    return answers.length ? "promises a delivery time that is not in the owner's saved answers. Copy a saved answer with its condition, or remove it." : "promises a delivery time the business has not agreed to. Remove it.";
  }
  if (TERMS.test(rest)) return `states a payment term or policy that is not in the owner's saved answers. ${answers.length ? "Copy a saved answer, or remove it." : "Remove it."}`;
  if (OFFER.test(rest)) return "offers a discount or something free that the business has not agreed to. Remove it.";
  // Hindi words turn up in English copy too, and the other way round.
  const hindi = hindiProblem(rest);
  if (hindi) return hindi;
  const invented = quantities(rest).find((q) => q.unit === "₹" && !prices.includes(q.value));
  return invented ? `mentions ${invented.text}, which is not one of the given prices.` : null;
}

/** What every writing prompt starts with. */
export const brandVoice = (business: Shop, language: Language = "english") => [
  `The business is ${business.name}, a small business in ${business.city}.`,
  `Customers: ${business.audience}`,
  `Tone: ${business.tone}`,
  business.voice_examples && `Sample lines, to show the tone only. Never reuse their words:\n${business.voice_examples}`,
  `Products and prices in rupees: ${JSON.stringify(business.products)}`,
  "Use only the facts and prices given. Never invent discounts, offers, free items, deadlines, delivery times, reviews, results, links or names. Write prices like ₹1,299.",
  "Never claim what customers said or did unless it is in the facts.",
  answersRule(business.answers),
  languageRule(language),
].filter(Boolean).join("\n");

export const namesOf = (business: Business) => [business.name, ...business.products.map((p) => p.name)];
export const proseRules = (business: Shop, language: Language = business.language): ProseRules =>
  ({ prices: business.products.map((p) => p.price), samples: business.voice_examples, language, names: namesOf(business), answers: business.answers });
