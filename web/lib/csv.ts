/** Reads CSV text, including quoted commas, quotes and line breaks. Accepts commas, semicolons or tabs. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^﻿/, "");
  const firstLine = input.slice(0, input.search(/\r?\n|$/));
  const separator = [",", ";", "\t"].reduce((best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') cell += input[++i];
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

/** A cell starting with one of these runs as a formula in a spreadsheet. Phone numbers and negative numbers are safe. */
const FORMULA = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?[\d\s().-]*\d[\d\s().-]*$/;

/** Writes CSV text. Text that would run as a formula is marked as text with a leading '. */
export const toCsv = (headings: string[], rows: (string | number | null | undefined)[][]) =>
  [headings, ...rows].map((row) => row.map((v) => {
    const text = String(v ?? "");
    const safe = typeof v === "string" && FORMULA.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  }).join(",")).join("\r\n");

export const IMPORT_FIELDS = {
  name: ["name", "full name", "lead name", "customer", "customer name"],
  email: ["email", "email address", "e-mail", "mail"],
  phone: ["phone", "phone number", "mobile", "mobile number", "whatsapp", "contact number"],
  instagram: ["instagram", "instagram name", "instagram username", "instagram handle", "insta"],
  source: ["source", "lead source", "channel"],
  interest: ["interest", "interested in", "product", "requirement"],
  est_value: ["value", "estimated value", "est value", "amount", "budget"],
  campaign: ["campaign", "campaign name", "campaign code"],
  buyer_type: ["buyer type", "buyer", "customer type", "type of customer"],
  language: ["language", "preferred language"],
  visits: ["visits", "total visits", "totalvisits"],
  time_on_site: ["time on site", "time on site seconds", "total time spent on website"],
  pages_per_visit: ["pages per visit", "page views per visit"],
  do_not_email: ["do not email", "opted out", "unsubscribed"],
} as const;
export type ImportField = keyof typeof IMPORT_FIELDS;

const tidy = (s: string) => s.trim().toLowerCase().replace(/[_\-\s]+/g, " ");
const SOURCE_NAMES: Record<string, string> = { "direct traffic": "website", direct: "website", web: "website", ig: "instagram", reference: "referral", friend: "referral", "organic search": "google", search: "google", "whats app": "whatsapp" };
const SOURCES = ["instagram", "website", "whatsapp", "referral", "google"];

const LANGUAGE_NAMES: Record<string, string> = { english: "english", hindi: "hindi", "हिन्दी": "hindi", "हिंदी": "hindi", hinglish: "hinglish" };

/** The first match wins, so "student club event" is a club. */
const BUYERS: [RegExp, string][] = [[/club|student|college|society/, "student_club"], [/event|organi[sz]er/, "event_organiser"], [/business|company|cafe|office|shop|firm/, "business"], [/individual|person|self|home/, "individual"]];

/** Matches columns by their headings and returns one object per row, ready to validate. */
export function readLeads(text: string): { columns: ImportField[]; rows: Record<string, unknown>[] } | { error: string } {
  const [header, ...body] = parseCsv(text);
  if (!header || body.length === 0) return { error: "This file has no rows below its heading row." };
  const headings = header.map(tidy);
  const at = new Map<ImportField, number>();
  for (const [field, names] of Object.entries(IMPORT_FIELDS) as [ImportField, readonly string[]][]) {
    const index = headings.findIndex((h) => names.some((n) => tidy(n) === h));
    if (index >= 0) at.set(field, index);
  }
  if (!at.has("name")) return { error: "We couldn't find a Name column. Add a heading row with Name, and Email or Phone." };
  if (!at.has("email") && !at.has("phone") && !at.has("instagram")) return { error: "We couldn't find an Email, Phone or Instagram column. Each lead needs one of them." };

  const number = (s: string) => s.replace(/[₹,\s]|^rs\.?/gi, "") || undefined;
  const rows = body.map((cells) => {
    const row: Record<string, unknown> = {};
    for (const [field, index] of at) {
      const value = (cells[index] ?? "").trim().replace(/^'(?=[=+\-@])/, ""); // Our own export marks such text.
      if (field === "source") {
        const name = tidy(value);
        const source = SOURCE_NAMES[name] ?? name;
        row.source = SOURCES.includes(source) ? source : "import";
      } else if (field === "buyer_type") row.buyer_type = BUYERS.find(([pattern]) => pattern.test(tidy(value)))?.[1] ?? null;
      else if (field === "language") row.language = LANGUAGE_NAMES[tidy(value)] ?? null;
      else if (field === "do_not_email") row.do_not_email = ["yes", "true", "1", "y"].includes(value.toLowerCase());
      else if (["est_value", "visits", "time_on_site", "pages_per_visit"].includes(field)) row[field] = number(value);
      else row[field] = value;
    }
    return { source: "import", ...row };
  });
  return { columns: [...at.keys()], rows };
}
