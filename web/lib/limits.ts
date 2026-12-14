import type { Db } from "@/lib/data/provider";
import { TooMany } from "@/lib/errors";

/** Enough for one busy person, and too few to use up the shared free AI limits. A campaign needs 4 to 6. */
export const AI_PER_MINUTE = 30;
export const GUESTS_PER_HOUR = 10;

/** Counts real AI calls this business made in the last minute. They are already saved, so every server sees the same count. */
export async function limitAi(db: Db, now = new Date()) {
  const recent = await db.list("ai_generations", { gte: { created_at: new Date(now.getTime() - 60_000).toISOString() } });
  if (recent.filter((g) => g.provider !== "recorded").length >= AI_PER_MINUTE) throw new TooMany("That's a lot of AI requests in one minute. Wait a moment, then try again.");
}

/** Kept in memory and never saved, because an IP address is personal data. Each server counts for itself. */
const starts = new Map<string, number[]>();

export function allowGuest(ip: string, now = Date.now()) {
  for (const [key, times] of starts) {
    const recent = times.filter((t) => t > now - 3_600_000);
    if (recent.length) starts.set(key, recent);
    else starts.delete(key);
  }
  const mine = starts.get(ip) ?? [];
  if (mine.length >= GUESTS_PER_HOUR) return false;
  starts.set(ip, [...mine, now]);
  return true;
}
