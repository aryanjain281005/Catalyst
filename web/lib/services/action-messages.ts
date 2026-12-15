/**
 * The message a Today card offers to send. Written by code from the rows, in the
 * lead's language, so every amount and date is the one on record. AI drafts for quiet
 * leads go through the follow-up writer and its checks instead.
 */
import type { Business, Language } from "@/lib/data/types";
import { money } from "@/lib/format";
import { advanceOf } from "@/lib/quote-math";
import { whatsappLink } from "@/lib/outreach";
import type { TodayCard } from "./actions";

type Words = { name: string; shop: string; url: string; total: string; advance: string; until: string };
type Template = Record<Language, (w: Words) => string>;

const date = (d: string, language: Language) => new Intl.DateTimeFormat(language === "hindi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d));

const TEMPLATES: Partial<Record<TodayCard["kind"], Template>> = {
  new_enquiry: {
    english: (w) => `Hi ${w.name}, thanks for writing to ${w.shop}! Which size and how many prints do you need, and by when? I'll send you the price straight away.`,
    hinglish: (w) => `Hi ${w.name}, ${w.shop} ko message karne ke liye thanks! Kaunsa size aur kitne prints chahiye, aur kab tak? Main turant price bhej deta hoon.`,
    hindi: (w) => `नमस्ते ${w.name} जी, ${w.shop} को लिखने के लिए धन्यवाद! कौन सा साइज़ और कितने प्रिंट चाहिए, और कब तक? मैं तुरंत दाम भेजता हूँ।`,
  },
  quote_unanswered: {
    english: (w) => `Hi ${w.name}, did you get a chance to look at the quote? Here it is again: ${w.url}. Happy to change the size or quantity.`,
    hinglish: (w) => `Hi ${w.name}, quote dekh paaye? Yeh raha link: ${w.url}. Size ya quantity badalni ho toh bata dijiye.`,
    hindi: (w) => `नमस्ते ${w.name} जी, क्या आपने कोटेशन देखा? यह रहा लिंक: ${w.url}। साइज़ या संख्या बदलनी हो तो बताइए।`,
  },
  quote_expiring: {
    english: (w) => `Hi ${w.name}, your quote for ${w.total} is valid until ${w.until}. You can accept it here: ${w.url}`,
    hinglish: (w) => `Hi ${w.name}, aapka ${w.total} ka quote ${w.until} tak valid hai. Yahan se accept kar sakte hain: ${w.url}`,
    hindi: (w) => `नमस्ते ${w.name} जी, आपका ${w.total} का कोटेशन ${w.until} तक मान्य है। यहाँ से मंज़ूर करें: ${w.url}`,
  },
  advance_due: {
    english: (w) => `Hi ${w.name}, to start printing we need the advance of ${w.advance}. You can pay it by UPI from this page: ${w.url}`,
    hinglish: (w) => `Hi ${w.name}, printing shuru karne ke liye ${w.advance} advance chahiye. Is page se UPI se pay kar sakte hain: ${w.url}`,
    hindi: (w) => `नमस्ते ${w.name} जी, छपाई शुरू करने के लिए ${w.advance} एडवांस चाहिए। इस पेज से UPI से भुगतान करें: ${w.url}`,
  },
  review_ask: {
    english: (w) => `Hi ${w.name}, hope the prints came out well! Could you reply with two lines about them? With your OK, we'd love to share it on our page.`,
    hinglish: (w) => `Hi ${w.name}, umeed hai prints achhe lage! Kya aap do line mein bata sakte hain kaise lage? Aapki permission se hum apne page par share karenge.`,
    hindi: (w) => `नमस्ते ${w.name} जी, उम्मीद है प्रिंट अच्छे लगे! क्या आप दो लाइन में बता सकते हैं कैसे लगे? आपकी अनुमति से हम इसे अपने पेज पर साझा करेंगे।`,
  },
};

/** What the card's Send button opens: the text, and a WhatsApp link. Null when this kind has no message of its own. */
export function cardMessage(card: TodayCard, business: Business, origin: string, demo = card.lead.is_demo) {
  const template = TEMPLATES[card.kind];
  if (!template) return null;
  const q = card.quote;
  const needsLink = card.kind === "quote_unanswered" || card.kind === "quote_expiring" || card.kind === "advance_due";
  if (needsLink && !q) return null;
  const language = card.lead.language;
  const text = template[language]({
    name: card.lead.name.split(" ")[0], shop: business.name,
    url: q ? `${origin.replace(/\/$/, "")}/q/${q.token}` : "",
    total: money(q?.total ?? card.order?.total ?? 0),
    advance: money(advanceOf(q?.total ?? card.order?.total ?? 0, q?.advance_pct ?? 50)),
    until: q ? date(q.valid_until, language) : "",
  });
  // Sample leads have invented numbers, so WhatsApp asks who to send to instead.
  return { text, whatsapp: whatsappLink(demo ? null : card.lead.phone ?? "", text) };
}
