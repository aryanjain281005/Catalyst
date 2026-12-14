import { fold } from "@/lib/llm/language";
import { addDays, indiaDay } from "@/lib/time";

/** Turns a customer's words for a day into a date, counted from when they wrote them. Code does this, so the AI only has to copy the words. */

const MONTHS: RegExp[] = [
  /jan(?:uary)?|जनवरी/, /feb(?:ruary)?|फरवरी/, /mar(?:ch)?|मार्च/, /apr(?:il)?|अप्रैल/, /may|मई/, /june?|जून/, /july?|जुलाई/, /aug(?:ust)?|अगस्त/,
  /sep(?:t(?:ember)?)?|सितंबर|सितम्बर/, /oct(?:ober)?|अक्टूबर/, /nov(?:ember)?|नवंबर|नवम्बर/, /dec(?:ember)?|दिसंबर|दिसम्बर/,
];
/** Sunday first, as Date counts them. */
const WEEKDAYS: RegExp[] = [
  /sun(?:day)?|ravivaa?r|itwaa?r|sandey|रविवार|इतवार/, /mon(?:day)?|somvaa?r|somwaa?r|सोमवार/, /tue(?:s(?:day)?)?|mangalvaa?r|mangalwaa?r|मंगलवार/, /wed(?:nesday)?|budhvaa?r|budhwaa?r|बुधवार/,
  /thu(?:rs?(?:day)?)?|guruvaa?r|guruwaa?r|brihaspativaa?r|गुरुवार|गुरूवार|बृहस्पतिवार/, /fri(?:day)?|shukravaa?r|shukrawaa?r|शुक्रवार/, /sat(?:urday)?|shanivaa?r|shaniwaa?r|शनिवार/,
];
const word = (r: RegExp | string) => `(?<![\\p{L}\\p{M}\\d])(?:${typeof r === "string" ? r : r.source})(?![\\p{L}\\p{M}\\d])`;
const has = (text: string, r: RegExp | string) => new RegExp(word(r), "iu").test(text);

const valid = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
};
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const COUNT: Record<string, number> = { a: 1, one: 1, ek: 1, एक: 1, two: 2, do: 2, दो: 2, three: 3, teen: 3, तीन: 3, four: 4, char: 4, चार: 4, five: 5, paanch: 5, पांच: 5, six: 6, seven: 7, saat: 7, सात: 7, ten: 10 };
const NUMBER = `(\\d{1,2}|${Object.keys(COUNT).join("|")})`;

export function dateFrom(words: string, said: Date): string | null {
  const text = fold(words).normalize("NFC").toLowerCase();
  const today = indiaDay(said);
  const [thisYear, thisMonth] = today.split("-").map(Number);
  /** The first time this day of the year comes round, today included. */
  const next = (m: number, d: number) => {
    const now = valid(thisYear, m, d);
    return now && now >= today ? now : valid(thisYear + 1, m, d);
  };

  const iso = /(?<!\d)(20\d{2})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(text);
  if (iso) return valid(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  // Indian order: day first.
  const slashed = /(?<!\d)(\d{1,2})[/.-](\d{1,2})(?:[/.-](20\d{2}|\d{2}))?(?!\d)/.exec(text);
  if (slashed) return slashed[3] ? valid(year(slashed[3]), Number(slashed[2]), Number(slashed[1])) : next(Number(slashed[2]), Number(slashed[1]));

  for (const [i, month] of MONTHS.entries()) {
    const day = "(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)";
    const tail = "(?:,?\\s*(20\\d{2})(?!\\d))?";
    const m = new RegExp(`(?<!\\d)${day}\\s*(?:of\\s+)?${word(month)}${tail}`, "iu").exec(text) ?? new RegExp(`${word(month)}\\s*${day}${tail}`, "iu").exec(text);
    if (m) return m[2] ? valid(Number(m[2]), i + 1, Number(m[1])) : next(i + 1, Number(m[1]));
  }

  if (has(text, "day after tomorrow|parson?|परसों")) return addDays(today, 2);
  if (has(text, "tomorrow|tmrw|tmr|kal|कल")) return addDays(today, 1);
  if (has(text, "today|tonight|aaj|आज")) return today;
  const within = new RegExp(`(?<![\\p{L}\\p{M}\\d])${NUMBER}\\s*(days?|din|dino|दिन\\p{M}*|weeks?|hafte|hafta|हफ्त\\p{M}*)(?![\\p{L}\\p{M}])`, "iu").exec(text);
  if (within) return addDays(today, (COUNT[within[1]] ?? Number(within[1])) * (/^(w|h|ह)/.test(within[2]) ? 7 : 1));

  const weekday = WEEKDAYS.findIndex((r) => has(text, r));
  if (weekday >= 0) return addDays(today, ((weekday - new Date(today).getUTCDay() + 7) % 7) || 7);
  if (/month[- ]?end|end of (?:the|this) month|mahine ke (?:end|aakhir)/.test(text)) return new Date(Date.UTC(thisYear, thisMonth, 0)).toISOString().slice(0, 10);

  // "By the 16th", "20 tak", "20 tarikh": the next such day of a month.
  const alone = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)(?![\p{L}\d])/iu.exec(text) ?? /(?<![\p{L}\d])(\d{1,2})\s*(?:tak|tareekh|tarikh|तारीख|तक)(?![\p{L}\p{M}])/iu.exec(text);
  if (alone) {
    for (let i = 0; i < 12; i++) {
      const month = new Date(Date.UTC(thisYear, thisMonth - 1 + i, 1));
      const day = valid(month.getUTCFullYear(), month.getUTCMonth() + 1, Number(alone[1]));
      if (day && day >= today) return day;
    }
  }
  return null;
}
