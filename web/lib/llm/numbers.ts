import { fold } from "./language";

/** A number and what it counts. The unit is empty when the text doesn't say. */
export type Quantity = { value: number; unit: string; text: string };

const WORDS = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const SPELLED = new RegExp(String.raw`\b(${WORDS.join("|")})\b`, "gi");
/** "Rs. 299" and "INR 299" read as "₹299", and "two leads" as "2 leads". */
export const even = (text: string) => fold(text).replace(/(?<![\p{L}\p{M}])(?:rs\.?|inr|रु\.?|रुपये|रुपए)\s*(?=\d)/giu, "₹").replace(SPELLED, (w) => String(WORDS.indexOf(w.toLowerCase()) + 2));

// Digits inside a code, such as A3 or F2, are not quantities.
const NUMBER = /(?<![\p{L}\d]|[\d][.,])(\d[\d,]*(?:\.\d+)?)/gu;
const KINDS: [string, RegExp][] = [
  ["lead", /^(leads?|enquir(y|ies)|hot|warm|cold)$/i], ["order", /^(orders?|ऑर्डर)$/i], ["click", /^clicks?$/i], ["reply", /^(reply|replies)$/i],
  ["impression", /^impressions?$/i], ["post", /^posts?$/i], ["hour", /^(hours?|घंट\S+|ghant\S+)$/i], ["day", /^(days?|दिन\S*|din|dino?n)$/i], ["week", /^(weeks?|हफ्त\S+|haft\S+)$/i], ["person", /^(people|लोग\S*|log)$/i],
];
/** A number before one of these belongs to something else: the 12 in "12 of 44 leads". */
const BREAK = /^(of|to|and|or|from|in|into|for|with|on|by|at|as|is|are|was|were|worth|than|went|who|that|per|a|the|this|का|की|के|में|से|और|ka|ki|ke|mein|se|aur)$/i;

function unitAfter(rest: string): string {
  if (/^\s*(\/-|rupees?\b|rupa[iy]+e\b|rupay\b|rs\b|inr\b|रुपय|रुपए|रु)/i.test(rest)) return "₹";
  if (/^\s*(%|percent\b)/i.test(rest)) return "%";
  if (/^\s?(x\b|×|times\b)/i.test(rest)) return "times";
  for (const word of rest.match(/^(?:[\s-]+[\p{L}\p{M}'’]+){1,3}/u)?.[0].split(/[\s-]+/).filter(Boolean) ?? []) {
    const kind = KINDS.find(([, test]) => test.test(word));
    if (kind) return kind[0];
    if (BREAK.test(word)) return "";
  }
  return "";
}

export function quantities(text: string): Quantity[] {
  const t = even(text);
  return [...t.matchAll(NUMBER)].flatMap((m) => {
    const rest = t.slice(m.index + m[0].length);
    if (/^(st|nd|rd|th)\b/i.test(rest)) return [];
    const scale = rest.match(/^\s?(k|lakhs?|crores?|haza+r|haja+r|हजार|लाख|करोड)(?![\p{L}\p{M}])/iu)?.[0] ?? "";
    const by = scale ? { k: 1e3, h: 1e3, ह: 1e3, l: 1e5, ल: 1e5, c: 1e7, क: 1e7 }[scale.trim()[0].toLowerCase() as "k"] : 1;
    const unit = t[m.index - 1] === "₹" || /₹\s$/.test(t.slice(0, m.index)) ? "₹" : unitAfter(rest.slice(scale.length));
    return [{ value: Number(m[1].replaceAll(",", "")) * by, unit, text: `${unit === "₹" ? "₹" : ""}${m[1].replace(/,$/, "")}${scale}${unit === "%" ? "%" : unit && unit !== "₹" ? ` (${unit})` : ""}` }];
  });
}

/** Every number in a text, whatever it counts. */
export const numbers = (text: string) => quantities(text).map((q) => q.value);

// "12 people" is a fair way to say "12 leads", but not the other way round.
const agree = (said: Quantity, known: Quantity) =>
  said.value === known.value && (said.unit === known.unit || !said.unit || !known.unit || (said.unit === "person" && known.unit === "lead"));

/** The first number in a text that its sources don't contain with the same meaning, or null. "7 orders" is not proven by "7 days". */
export function unsupported(text: string, sources: string[], { atLeast = 0, also = [] }: { atLeast?: number; also?: number[] } = {}): string | null {
  const known = [...sources.flatMap(quantities), ...also.map((value) => ({ value, unit: "", text: "" }))];
  return quantities(text).find((q) => q.value >= atLeast && !known.some((k) => agree(q, k)))?.text ?? null;
}
