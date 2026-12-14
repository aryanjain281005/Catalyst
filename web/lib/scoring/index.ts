import type { LeadActivity, ScoringRule } from "@/lib/data/types";
import { DAY_MS, indiaDay } from "@/lib/time";

export const FIT_WEIGHT = 0.6;
export const ENGAGEMENT_WEIGHT = 0.4;

export const HOT = 60;
export const WARM = 35;

export type Band = "hot" | "warm" | "cold";
export type EngagementEvent = { type: LeadActivity["type"]; occurred_at: string; points: number };
export type Engagement = { score: number; optedOut: boolean; events: EngagementEvent[] };

type Activity = Pick<LeadActivity, "type" | "occurred_at">;
type Rule = Pick<ScoringRule, "event_type" | "points" | "daily_cap" | "half_life_days" | "active">;

/**
 * Adds up points for what a lead has done, losing half of each event's value
 * every half-life. Calculated on read, because the answer changes every day.
 */
export function engagement(activities: Activity[], rules: Rule[], now: Date): Engagement {
  const byType = new Map(rules.filter((r) => r.active).map((r) => [r.event_type, r]));
  const perDay = new Map<string, number>();
  const events: EngagementEvent[] = [];
  for (const { type, occurred_at } of activities.toSorted((a, b) => a.occurred_at.localeCompare(b.occurred_at))) {
    const rule = byType.get(type);
    const at = new Date(occurred_at);
    if (!rule || at > now) continue;
    const day = `${type} ${indiaDay(at)}`;
    const count = (perDay.get(day) ?? 0) + 1;
    perDay.set(day, count);
    if (rule.daily_cap && count > rule.daily_cap) continue;
    const age = (now.getTime() - at.getTime()) / DAY_MS;
    events.push({ type, occurred_at, points: rule.points * Math.pow(0.5, age / rule.half_life_days) });
  }
  const optedOut = activities.some((a) => a.type === "opted_out");
  const total = events.reduce((sum, e) => sum + e.points, 0);
  return {
    score: optedOut ? 0 : Math.round(Math.max(0, Math.min(100, total))),
    optedOut,
    events: events.sort((a, b) => b.points - a.points),
  };
}

/** One number to sort by. Null until the model has scored the lead. */
export const priority = (fit: number | null, engaged: number) =>
  fit === null ? null : Math.round(FIT_WEIGHT * fit + ENGAGEMENT_WEIGHT * engaged);

export const band = (score: number): Band => (score >= HOT ? "hot" : score >= WARM ? "warm" : "cold");
