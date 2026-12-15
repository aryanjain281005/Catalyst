import { TIME_ZONE } from "./time";
import type { LostReason } from "@/lib/data/types";

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const money = (n: number) => rupees.format(n);

const dateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
});
export const when = (iso: string) => dateTime.format(new Date(iso));

const clock = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });
/** Only the time of day, as "9:41 pm". */
export const timeOf = (iso: string) => clock.format(new Date(iso));
const fullDay = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
/** "20 Nov 2026" */
export const fullDate = (iso: string) => fullDay.format(new Date(iso));

const dayOnly = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
/** A YYYY-MM-DD day as "5 Jan". */
export const day = (d: string) => dayOnly.format(new Date(d));
const withYear = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
/** A YYYY-MM-DD day as "5 Jan 2026". */
export const dayYear = (d: string) => withYear.format(new Date(d));

export function ago(iso: string, now = new Date()) {
  const minutes = Math.round((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** "Sneha Agarwal" becomes "Sneha A.", the most the AI is told. */
export const shortName = (name: string) => {
  const [first, ...rest] = name.split(" ");
  return rest.length ? `${first} ${rest.at(-1)![0]}.` : first;
};

/** For lang="", so screen readers and browsers treat Hindi as Hindi. */
export const langOf = (text: string) => (/\p{Script=Devanagari}/u.test(text) ? "hi" : undefined);

const LABELS: Record<string, string> = { hindi: "Hindi (हिन्दी)", whatsapp: "WhatsApp", linkedin: "LinkedIn", x: "X" };
/** "site_visit" becomes "Site visit". */
export const label = (key: string) => LABELS[key] ?? (key[0].toUpperCase() + key.slice(1)).replaceAll("_", " ");

export const count = (n: number, noun: string) => `${n.toLocaleString("en-IN")} ${n === 1 ? noun : `${noun}s`}`;

const LOST: Record<LostReason, string> = { price: "Price", timing: "Timing", went_elsewhere: "Bought elsewhere", no_reply: "No reply", spec_mismatch: "We don't make it", other: "Another reason" };
export const lostReason = (r: LostReason) => LOST[r];
