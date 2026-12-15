import type { Db } from "@/lib/data/provider";
import { TooMany } from "@/lib/errors";

/** Enough for one busy person, and too few to use up the shared free AI limits. A campaign needs 5 to 7. */
export const AI_PER_MINUTE = 30;
export const GUESTS_PER_HOUR = 10;
/** Several people in one hostel or office can share an address. */
export const ENQUIRIES_PER_TEN_MINUTES = 8;
/** Opening or answering quote links. Plenty for a customer, too few to guess tokens. */
export const QUOTE_VIEWS_PER_TEN_MINUTES = 60;
export const QUOTE_ANSWERS_PER_TEN_MINUTES = 10;

/** Counts real AI calls this business made in the last minute. They are already saved, so every server sees the same count. */
export async function limitAi(db: Db, now = new Date()) {
  const recent = await db.list("ai_generations", { gte: { created_at: new Date(now.getTime() - 60_000).toISOString() } });
  if (recent.filter((g) => g.provider !== "recorded").length >= AI_PER_MINUTE) throw new TooMany("That's a lot of AI requests in one minute. Wait a moment, then try again.");
}

/** Counts in memory and never saves anything, because an IP address is personal data. Each server counts for itself. */
function perNetwork(most: number, windowMs: number) {
  const seen = new Map<string, number[]>();
  return (ip: string, now = Date.now()) => {
    for (const [key, times] of seen) {
      const recent = times.filter((t) => t > now - windowMs);
      if (recent.length) seen.set(key, recent);
      else seen.delete(key);
    }
    const mine = seen.get(ip) ?? [];
    if (mine.length >= most) return false;
    seen.set(ip, [...mine, now]);
    return true;
  };
}

export const allowGuest = perNetwork(GUESTS_PER_HOUR, 3_600_000);
export const allowEnquiry = perNetwork(ENQUIRIES_PER_TEN_MINUTES, 600_000);
export const allowQuoteView = perNetwork(QUOTE_VIEWS_PER_TEN_MINUTES, 600_000);
export const allowQuoteAnswer = perNetwork(QUOTE_ANSWERS_PER_TEN_MINUTES, 600_000);
