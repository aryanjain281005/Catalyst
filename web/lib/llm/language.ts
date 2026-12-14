import type { Language } from "@/lib/data/types";

/**
 * Hindi in Devanagari, and Hinglish: everyday Hindi in Latin letters. The checks in
 * prose.ts read English. The ones here say the same things about the other two.
 */

/** One spelling for what can be typed in several ways: ज़ and ज, ँ and ं, ५ and 5. */
export const fold = (text: string) =>
  text.normalize("NFC").replace(/\u093c/g, "").replace(/\u0901/g, "\u0902").replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));

/** `\b` only knows Latin letters, so whole words are found with these instead. */
const word = (pattern: string) => new RegExp(String.raw`(?<![\p{L}\p{M}])(?:${pattern})(?![\p{L}\p{M}])`, "iu");
const start = (pattern: string) => new RegExp(String.raw`(?<![\p{L}\p{M}])(?:${pattern})`, "iu");

const OFFER = word("डिस्काउंट|मुफ्त|फ्री|निशुल्क|निःशुल्क|कैशबैक|muft|nishulk|एक के साथ एक|ek ke sa+th ek|(?:छूट|chho+t|chhut)(?!\\s+(?:न\\s+|na\\s+)?(?:जा|गय|ja|ga))");

const COUNT = String.raw`(?:\d+|एक|दो|तीन|चार|पांच|छह|सात|कुछ|ek|do|teen|cha+r|pa+nch|chhe|sa+t|kuch)(?:\s*(?:-|–|से|se)\s*\d+)?`;
const DAY = "सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|somva+r|mangalva+r|budhva+r|guruva+r|shukrava+r|shaniva+r|raviva+r|(?:mon|tues|wednes|thurs|fri|satur|sun)day";
const SOON = start(String.raw`${COUNT}\s+(?:घंट|दिन|हफ्त|सप्ताह|ghant|din|haft)[\p{L}\p{M}]*\s+(?:में|के अंदर|के भीतर|mein|me|main|ke andar|ke bh[ie]+tar)(?![\p{L}\p{M}])|(?:आज|कल|परसों|aaj|kal|parso|${DAY})\s+(?:तक|tak)(?![\p{L}\p{M}])`);
const FULFIL = /डिल[िी]वर|शिप|पहुंच|प्रिंट|पोस्टर|तैयार|ऑर्डर|मिल|छप|हाथ|deliver|\bship|pahun?ch|print|poster|ta[iy]+a+r|ready|order|\bmil|chhap|ha+th/iu;
const THEIR_DATE = /फेस्ट|इवेंट|कार्यक्रम|शादी|जन्मदिन|बर्थडे|परीक्षा|एग्जाम|पार्टी|बता|जवाब|बात|सोच|fest|event|sha+di|janamdin|birthday|exam|party|bata|jawab|reply|ba+t\b|call|soch/iu;
/** "Aaj hi order karein" is fine. "Aaj hi mil jayega" is a promise. */
const AT_ONCE = start(String.raw`(?:(?:आज|कल|aaj|kal)\s+(?:ही|hi)|उसी दिन|usi din|तुरंत|फटाफट|झटपट|जल्दी?|turant|[pf]h?ata[pf]h?at|jhatpat|jaldi?)\s[^.!?।\n]{0,30}(?:डिल[िी]वर|पहुंच|तैयार|प्रिंट हो|छप|मिल(?:ेग|ेंग| जा)|deliver|pahun?ch|ta[iy]+a+r|ready|print ho|chhap|mil(?:eg|eng| ja))`);

const TRACKING = start(String.raw`(?:हमने|मैंने|hum ?ne|maine)\s+(?:\S+\s+){0,3}(?:देखा|नोटिस|dekha|notice)|(?:आपने|aap ?ne)\s+(?:\S+\s+){0,4}(?:खोला|क्लिक|विजिट|khola|click|visit)`);
const EVIDENCE = start(String.raw`(?:शोध|रिसर्च|अध्ययन|आंकडे|डेटा|सर्वे|research|study|studies|data|survey|experts?)\s+(?:के अनुसार|के मुताबिक|से पता|बता|दिखा|कहत|साबित|ke muta+bik|ke anusa+r|se pata|batat|dikhat|kehte|kehti|kehta|sa+bit)`);
const STALLS = start(String.raw`(?:पता|चेक|pata|check)\s+(?:करके|कर के|karke|kar ke)\s+(?:\S+\s+){0,2}(?:बताते|बताएंगे|बता देंगे|batate|batayenge|bataenge|bata denge)|(?:हम|hum)\s+(?:\S+\s+){0,3}(?:बताएंगे|बता देंगे|batayenge|bataenge|bata denge)|(?:जल्दी?|jaldi?)\s+(?:(?:ही|hi)\s+)?(?:\S+\s+){0,3}(?:बताएंगे|संपर्क|जवाब देंगे|अपडेट|batayenge|bataenge|sampark|jawab denge|update|contact)|(?:वापस|wapas)\s+(?:आते|आएंगे|संपर्क|aate|aayenge|aaenge|contact|sampark)`);

/** A price in words can't be compared with the price list, so it isn't allowed. */
const WORDED_PRICE = /(?<![\p{L}\p{M}\d])(?!कितने|कुछ|kitne|kuch)[\p{L}\p{M}]+\s+(?:रुपये|रुपए|रुपया|rupaye|rupay|rupaiye|rupees?)(?![\p{L}\p{M}])/iu;
const SCALED_PRICE = /\d\s*(?:सौ|हजार|लाख|करोड|sau|haza+r|haja+r|lakhs?|crores?|thousand|hundred)\s+(?:रु|rup)/iu;

/** Says the rest of a sentence, like proseProblem, or null. */
export function hindiProblem(text: string): string | null {
  const t = fold(text);
  if (TRACKING.test(t)) return "mentions watching what people did online. Remove that.";
  if (EVIDENCE.test(t)) return "claims evidence nobody gave you. Remove the claim.";
  if (AT_ONCE.test(t) || t.split(/(?<=[.!?।])\s+|\n/).some((s) => SOON.test(s) && (FULFIL.test(s) || !THEIR_DATE.test(s)))) return "promises a delivery time the business has not agreed to. Remove it.";
  if (OFFER.test(t)) return "offers a discount or something free that the business has not agreed to. Remove it.";
  if (WORDED_PRICE.test(t) && !SCALED_PRICE.test(t)) return "writes a price in words. Write prices in digits, like ₹1,299.";
  return null;
}
export const stallsInHindi = (text: string) => STALLS.test(fold(text));

// --- Which language -------------------------------------------------------

const DEVANAGARI = /\p{Script=Devanagari}/u;
/** Common Hindi words that are not English words too. */
const ROMAN_HINDI = new Set("hai hain aap aapka aapke aapki aapko ka ki ke ko kya nahi nahin liye aur bhi chahiye karo karein kare karna hum humare hamare humara mein apna apne apni yeh toh abhi kaise kaisa wala wale wali hoga sakte sakta batao bataiye batayein bataye dekho dekhiye banao chalo raha rahe rahi ek saath sirf kitne kaun kahan jab tab lekin agar dein lijiye kijiye namaste milega milegi milenge jayega jayegi dusre dusra hamari jaise zaroor accha achha ghar pasand dijiye bhejo bhejiye banayein banate banaye khaas koi unka deewar diwar yaad yaadein".split(" "));
const romanHindi = (text: string) => new Set((text.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => ROMAN_HINDI.has(w))).size;

const devanagariShare = (text: string) => {
  const letters = text.match(/\p{L}/gu) ?? [];
  return letters.length ? letters.filter((l) => DEVANAGARI.test(l)).length / letters.length : 0;
};

/** The language a text is in, as far as these three go. */
export const languageOf = (text: string): Language => (devanagariShare(text) >= 0.4 ? "hindi" : romanHindi(text) >= 2 ? "hinglish" : "english");

/** Wrong language or script. `names` are product and business names, which may stay in Latin letters. */
export function languageProblem(text: string, language: Language, names: string[] = []): string | null {
  const rest = names.toSorted((a, b) => b.length - a.length).reduce((t, n) => (n ? t.replaceAll(n, " ") : t), text);
  if (language === "hindi") return devanagariShare(rest) >= 0.5 ? null : "is not in Hindi. Write it in everyday Hindi, in Devanagari script.";
  if (DEVANAGARI.test(rest)) return language === "hinglish" ? "uses Devanagari script. Write Hinglish in Latin letters only." : "uses Hindi script. Write it in English.";
  if (language === "hinglish" && romanHindi(rest) < Math.min(2, Math.ceil(rest.split(/\s+/).filter(Boolean).length / 6))) return "is in English. Write Hinglish: everyday Hindi in Latin letters, mixed with common English words.";
  return null;
}

const NEUTRAL = "Address the reader as आप. You don't know their gender, so ask with forms that don't show it, such as क्या आपको ... चाहिए?, not चाहते हैं or चाहती हैं.";
/** What the AI is told about the language, or nothing for English. */
export const languageRule = (language: Language) => ({
  english: "",
  hindi: `Write everything customers will read in natural, everyday Hindi in Devanagari script, the way a friendly shop talks, not textbook Hindi. Product names, the business name and words like A3 may stay in English letters. Write prices and numbers in digits 0 to 9, like ₹1,299, never in words. ${NEUTRAL}`,
  hinglish: `Write everything customers will read in Hinglish: everyday spoken Hindi in Latin letters, mixed with the English words people in India really use, such as poster, order and design. No Devanagari. Spell Hindi simply, like "aapke room ke liye". Write prices and numbers in digits, like ₹1,299, never in words. ${NEUTRAL.replace("आप", "aap").replace("क्या आपको ... चाहिए?", "\"kya aapko ... chahiye?\"").replace("चाहते हैं or चाहती हैं", "\"chahte hain\" or \"chahti hain\"")}`,
}[language]);
