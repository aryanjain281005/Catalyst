import { money } from "@/lib/format";
import { IMPOSTER } from "./imposter";
import type { ChatMessage, Language, Lead, LeadActivity } from "../types";

/**
 * Invented WhatsApp chats for the demo leads. Each one follows the lead's own timeline: the
 * same moments, the same product and the same amount. The words never depend on today's date,
 * so recorded AI answers about them stay valid.
 */
type Facts = { name: string; want: string; q: number; total: string; half: string };
type Say = (f: Facts) => string;
type Pair = [question: Say, answer: Say];
type Script = {
  ask: Say[]; opener: Say[]; prices: Say[]; delivery: Pair[]; more: Pair[]; quoteAsk: Say[]; quote: Say[];
  confirm: Say[]; paid: Say[]; received: Say[]; delivered: Pair[]; lost: Say[]; bye: Say[]; stop: Say[];
};

const ENGLISH: Script = {
  ask: [
    (f) => `Hi! I'd like ${f.want}. What would it cost?`,
    (f) => `Hello, do you print ${f.want}?\nneed them by Friday if possible`,
    (f) => `Hey, saw your page. I want ${f.want} for my hostel room`,
    (f) => `Hi, looking for ${f.want}. It's for my sister's birthday on 14 January`,
    (f) => `Good evening. Please share the price for ${f.want}`,
    (f) => `hi need ${f.want} before next Saturday, possible?`,
    (f) => `Hello! We are planning an event and need ${f.want}`,
  ],
  opener: [
    (f) => `Hi ${f.name}, this is IMPOSTER. You asked about ${f.want}. Prices start with A3 at ₹299 and A2 at ₹499.`,
    (f) => `Hi ${f.name}! Thanks for writing to IMPOSTER about ${f.want}. Shall I send you the sizes and prices here?`,
  ],
  prices: [
    () => "Hi! Yes, we do. A3 is ₹299 and A2 is ₹499. Do you have the picture ready?",
    () => "Hello! Sure. A3 ₹299, A2 ₹499, photo wall set ₹999, framed ₹1,299. Which one do you want?",
    () => "Hi, thanks for writing! Send us the picture and we'll check if it's sharp enough to print.",
  ],
  delivery: [
    [() => "How many days for delivery?", () => "3 to 4 days within the city, about a week outside it."],
    [() => "When will I get it if I order today?", () => "In 3 to 4 days within the city. We share tracking when it goes out."],
    [() => "Is delivery free? And how long does it take?", () => "Delivery is free in the city and takes 3 to 4 days."],
  ],
  more: [
    [() => "Can I pay by UPI?", () => "Yes, UPI works. Half in advance, the rest on delivery."],
    [() => "Can you add a name at the bottom?", () => "Sure, adding text is free. Tell us the words and where you want them."],
    [() => "Is there a discount if I order more?", () => "Yes, from 50 prints on it's ₹4,999 for every 50."],
    [() => "Matte or glossy, which is better?", () => "Matte for rooms with a lot of light, it doesn't reflect. The price is the same."],
    [() => "Do you have a shop I can visit?", () => "Not yet, we only deliver. We can send you a photo of the print before it leaves."],
  ],
  quoteAsk: [
    (f) => `Ok please send me the final price for ${f.want}`,
    (f) => `What's the total for ${f.want}?`,
    (f) => `Great. Can you send a quote for ${f.want}?`,
  ],
  quote: [
    (f) => `${cap(f.want)}: ${f.total} in all, delivery included. Half in advance to start.`,
    (f) => `The total for ${f.want} is ${f.total}. We start printing once you pay ${f.half} in advance.`,
  ],
  confirm: [() => "Looks good, please go ahead", () => "Done, confirm my order", () => "ok let's do it 👍"],
  paid: [(f) => `Paid ${f.half} advance just now`, (f) => `Sent ${f.half}. Please check`, (f) => `${f.half} transferred, here is the screenshot`],
  received: [() => "Got it, thank you! Your order is confirmed.", () => "Received. Printing starts today 🙌"],
  delivered: [
    [() => "Got the parcel, the print looks great!! 😍", () => "So happy to hear it! Would love a photo of your wall."],
    [() => "Delivered today. Thank you so much", () => "Thank you for ordering with us!"],
    [() => "Received it, but one corner is bent", () => "Sorry about that! We'll send a new print tomorrow, free of course."],
  ],
  lost: [
    (f) => `${f.total} is too much for me, sorry`,
    () => "Found another shop that does it cheaper. Thanks anyway",
    () => "We already got it printed at a shop near campus, thanks",
    () => "The event got postponed, so we don't need them now",
    () => "I wanted a canvas print, you only do paper right? Leaving it then",
  ],
  bye: [() => "No problem! Write to us any time.", () => "Sure, thanks for telling us."],
  stop: [() => "Please don't message me again", () => "Not interested, please remove my number"],
};

const HINGLISH: Script = {
  ask: [
    (f) => `Bhaiya ${f.want} chahiye, kitne ka padega?`,
    (f) => `Hi, ${f.want} print ho jayega kya? Friday tak chahiye`,
    (f) => `Hello, dost ke birthday ke liye ${f.want} chahiye, 14 January ko hai`,
    (f) => `${f.want} ka rate batao please`,
    (f) => `Namaste, hostel room ke liye ${f.want} lena hai`,
  ],
  opener: [(f) => `Hi ${f.name}, IMPOSTER se bol rahe hain. Aapne ${f.want} ke baare mein poocha tha. A3 ₹299 aur A2 ₹499 ka hai.`],
  prices: [
    () => "Haan bilkul! A3 ₹299, A2 ₹499, framed ₹1,299. Photo bhej do, hum check kar lenge.",
    () => "Hi! Ho jayega. A3 ₹299 ka hai aur A2 ₹499 ka. Kaunsa size chahiye?",
  ],
  delivery: [
    [() => "Delivery mein kitne din lagenge?", () => "City mein 3 se 4 din, bahar ek hafta."],
    [() => "kab tak mil jayega?", () => "Order ke baad 3 se 4 din mein, city mein delivery free hai."],
  ],
  more: [
    [() => "UPI chalega?", () => "Haan ji, aadha advance aur baaki delivery pe."],
    [() => "Neeche naam likhwa sakte hain kya?", () => "Haan, text add karna free hai. Kya likhna hai bata do."],
    [() => "zyada lene pe discount milega?", () => "50 prints ₹4,999 mein ho jayenge."],
  ],
  quoteAsk: [(f) => `Theek hai, ${f.want} ka total bata do`, (f) => `final price kya hoga ${f.want} ka?`],
  quote: [
    (f) => `${cap(f.want)} ka total ${f.total} hoga, delivery ke saath. Aadha advance.`,
    (f) => `Total ${f.total}. ${f.half} advance ke baad printing shuru kar denge.`,
  ],
  confirm: [() => "Done bhaiya, bana do", () => "Theek hai, order confirm karo", () => "ok kar do 👍"],
  paid: [(f) => `${f.half} advance bhej diya`, (f) => `Payment kar diya ${f.half}, check karo`],
  received: [() => "Mil gaya, thank you! Order confirm hai.", () => "Aa gaya 🙌 Aaj se printing shuru."],
  delivered: [
    [() => "Parcel mil gaya, mast print hai 🔥", () => "Wah! Wall ki photo zaroor bhejna."],
    [() => "Mil gaya bhaiya, thank you", () => "Thank you! Phir milenge."],
    [() => "Print mil gaya par ek side pe scratch hai", () => "Sorry! Kal naya print bhej dete hain, free mein."],
  ],
  lost: [
    (f) => `${f.total} thoda zyada hai, budget nahi hai`,
    () => "Doosri jagah saste mein mil gaya, thanks",
    () => "Event cancel ho gaya, abhi nahi chahiye",
  ],
  bye: [() => "Koi baat nahi! Kabhi bhi message karna.", () => "Theek hai, batane ke liye thanks."],
  stop: [() => "Please message mat karo", () => "Nahi chahiye bhai, number hata do"],
};

const HINDI: Script = {
  ask: [
    (f) => `नमस्ते, मुझे ${f.want} चाहिए। कितने का होगा?`,
    (f) => `भैया ${f.want} का रेट बताइए, शुक्रवार तक चाहिए`,
    (f) => `नमस्ते, बेटी के जन्मदिन के लिए ${f.want} चाहिए, 14 जनवरी को है`,
  ],
  opener: [(f) => `नमस्ते ${f.name} जी, हम IMPOSTER से हैं। आपने ${f.want} के बारे में पूछा था। A3 ₹299 और A2 ₹499 का है।`],
  prices: [() => "जी, हो जाएगा। A3 ₹299 और A2 ₹499 का है। फोटो भेज दीजिए।"],
  delivery: [
    [() => "कितने दिन में मिलेगा?", () => "शहर में 3 से 4 दिन, बाहर एक हफ़्ता।"],
    [() => "डिलीवरी कब तक हो जाएगी?", () => "ऑर्डर के 3 से 4 दिन बाद। शहर में डिलीवरी मुफ़्त है।"],
  ],
  more: [[() => "UPI से पैसे दे सकते हैं?", () => "जी हाँ, आधा पहले और बाकी डिलीवरी पर।"]],
  quoteAsk: [(f) => `ठीक है, ${f.want} का कुल कितना होगा?`],
  quote: [(f) => `${f.want} का कुल ${f.total} होगा, डिलीवरी के साथ। आधा एडवांस।`],
  confirm: [() => "ठीक है, बना दीजिए", () => "ऑर्डर पक्का कर दीजिए"],
  paid: [(f) => `${f.half} एडवांस भेज दिया`],
  received: [() => "मिल गया, धन्यवाद! आपका ऑर्डर पक्का है।"],
  delivered: [[() => "पार्सल मिल गया, बहुत सुंदर है 🙏", () => "धन्यवाद! हमें खुशी हुई।"]],
  lost: [(f) => `${f.total} ज़्यादा है, अभी नहीं लेंगे`, () => "दूसरी दुकान से ले लिया, धन्यवाद"],
  bye: [() => "कोई बात नहीं, धन्यवाद।"],
  stop: [() => "कृपया दोबारा मैसेज न करें"],
};
const SCRIPTS: Record<Language, Script> = { english: ENGLISH, hinglish: HINGLISH, hindi: HINDI };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** What they want in words, with a number that fits the order value. */
export function wanted(lead: Pick<Lead, "interest" | "est_value">, language: Language) {
  const price = IMPOSTER.products.find((p) => p.name === lead.interest)!.price;
  const packs = Math.max(1, Math.round(lead.est_value / price));
  const q = lead.interest === "Bulk event posters" ? packs * 50 : packs;
  const s = q === 1 ? "" : "s";
  const names: Record<string, [string, string]> = {
    "Custom A3 poster": [`A3 poster${s}`, "A3 पोस्टर"], "Custom A2 poster": [`A2 poster${s}`, "A2 पोस्टर"], "Photo wall set": [`photo wall set${s}`, "फोटो वॉल सेट"],
    "Framed poster": [`framed poster${s}`, "फ्रेम वाला पोस्टर"], "Bulk event posters": ["event posters", "इवेंट पोस्टर"],
  };
  return { q, want: `${q} ${names[lead.interest][language === "hindi" ? 1 : 0]}` };
}

export type ChatRow = Pick<ChatMessage, "direction" | "sender_label" | "body" | "kind" | "sent_at">;

/** The chat behind one lead's timeline, or nothing when they never used WhatsApp. `hello` is the first message when a message test wrote it. */
export function chatFor(lead: Lead, log: LeadActivity[], hello: string | null, random: () => number, now: Date): ChatRow[] {
  const on = (type: LeadActivity["type"]) => log.filter((a) => a.type === type && a.channel === "whatsapp");
  const sent = on("message_sent");
  const began = log.find((a) => a.type === "created")!;
  if (!lead.phone || (sent.length === 0 && began.channel !== "whatsapp")) return [];

  const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)];
  const r = random();
  const language: Language = lead.language ?? (r < 0.5 ? "english" : r < 0.87 ? "hinglish" : "hindi");
  const script = SCRIPTS[language];
  const facts: Facts = { name: lead.name.split(" ")[0], ...wanted(lead, language), total: money(lead.est_value), half: money(Math.round(lead.est_value / 2)) };

  const rows: ChatRow[] = [];
  const minutes = (from: string, min: number, max: number) => new Date(Date.parse(from) + (min + random() * (max - min)) * 60_000).toISOString();
  const add = (direction: "in" | "out", at: string, body: string, kind: ChatMessage["kind"] = "text") => {
    if (at <= now.toISOString()) rows.push({ direction, sender_label: direction === "in" ? lead.name : IMPOSTER.name, body, kind, sent_at: at });
    return at;
  };

  if (began.channel === "whatsapp") {
    const at = add("in", began.occurred_at, pick(script.ask)(facts));
    if (random() < 0.25) add("in", minutes(at, 1, 3), "<Media omitted>", "media");
  }
  const [first, quote] = [sent.find((a) => !a.body.startsWith("Sent a quote") && !a.body.startsWith("Sent follow-up")), sent.find((a) => a.body === "Sent a quote")];
  if (first) add("out", first.occurred_at, hello ?? pick(began.channel === "whatsapp" ? script.prices : script.opener)(facts));
  for (const a of sent.filter((s) => s.body.startsWith("Sent follow-up"))) add("out", a.occurred_at, a.body.replace(/^Sent follow-up \d+: /, ""));

  const asked = on("quote_requested")[0];
  for (const reply of on("reply_received")) {
    const [question, answer] = pick(script.delivery);
    add("in", reply.occurred_at, question(facts));
    // Without a later message from the shop, the question is still open. That is what the owner should see.
    if (!asked) continue;
    const answered = add("out", minutes(reply.occurred_at, 4, 50), answer(facts));
    if (random() < 0.6) {
      const [also, then] = pick(script.more);
      add("out", minutes(add("in", minutes(answered, 2, 9), also(facts)), 1, 8), then(facts));
    }
  }
  if (asked) add("in", asked.occurred_at, pick(script.quoteAsk)(facts));
  if (quote) add("out", quote.occurred_at, pick(script.quote)(facts));
  const closed = log.findLast((a) => a.type === "status_changed" && (a.detail.to === "won" || a.detail.to === "lost"));
  if (quote && closed?.detail.to === "won") {
    const ok = add("in", closed.occurred_at, pick(script.confirm)(facts));
    const paid = add("in", minutes(ok, 3, 40), pick(script.paid)(facts));
    const got = add("out", minutes(paid, 2, 30), pick(script.received)(facts));
    const [thanks, reply] = pick(script.delivered);
    add("out", minutes(add("in", minutes(got, 4_300, 6_500), thanks(facts)), 5, 90), reply(facts));
  } else if (quote && closed?.detail.to === "lost" && random() < 0.8) {
    add("out", minutes(add("in", closed.occurred_at, pick(script.lost)(facts)), 5, 60), pick(script.bye)(facts));
  }
  for (const stop of on("opted_out")) add("in", stop.occurred_at, pick(script.stop)(facts));
  return rows.sort((a, b) => a.sent_at.localeCompare(b.sent_at));
}
