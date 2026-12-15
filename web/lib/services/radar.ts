/**
 * Festival radar: festivals three to six weeks ahead, set beside what the shop sold around
 * the same festival last year. Counted by code from orders; no AI.
 */
import { z } from "zod";
import calendar from "@/lib/data/calendar/occasions-2026-2027.json";
import type { Db } from "@/lib/data/provider";
import type { Order } from "@/lib/data/types";
import { addDays, DAY_MS, indiaDay } from "@/lib/time";
import { reminderBlock } from "./after-sale";

export const calendarSchema = z.object({
  about: z.string().min(1),
  rows: z.array(z.strictObject({
    key: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1).max(80),
    date: z.iso.date(),
    source: z.url().startsWith("https://"),
    approximate: z.boolean(),
  })).min(1),
});
export type CalendarDay = z.infer<typeof calendarSchema>["rows"][number];
export const CALENDAR: CalendarDay[] = calendarSchema.parse(calendar).rows;

/** Cards cover festivals this many days ahead. */
export const RADAR_FROM = 21;
export const RADAR_TO = 42;
/** Last year's orders count when they came this many days either side of last year's date. */
export const WINDOW_DAYS = 10;
/** Fewer orders than this last year is not a pattern. */
export const MIN_ORDERS = 3;
/** Orders older than this mean the shop has a last year. */
export const FIRST_YEAR_DAYS = 300;

export type RadarCard = {
  key: string; name: string; date: string; days: number; approximate: boolean; source: string;
  /** Null when the calendar has no date for last year. */
  last: null | { date: string; from: string; to: string; orders: number; rupees: number; customers: number; reachable: number; source: string };
};

const dayOf = (o: Pick<Order, "created_at">) => indiaDay(new Date(o.created_at));

/** Last year's orders around a date, and who among those customers may be messaged. */
export function lastYear(orders: Order[], date: string, reachable: (leadId: string) => boolean) {
  const from = addDays(date, -WINDOW_DAYS), to = addDays(date, WINDOW_DAYS);
  const hit = orders.filter((o) => o.status !== "cancelled" && dayOf(o) >= from && dayOf(o) <= to);
  const customers = [...new Set(hit.map((o) => o.lead_id))];
  return { from, to, orders: hit.length, rupees: hit.reduce((t, o) => t + o.total, 0), customers: customers.length, reachable: customers.filter(reachable).length };
}

/**
 * The cards for today. A shop with a year of history sees only festivals that brought
 * MIN_ORDERS or more last time. A younger shop sees every festival, marked "no history yet".
 */
export function radarCards(input: { now: Date; orders: Order[]; reachable: (leadId: string) => boolean; since: string | null; days?: CalendarDay[] }) {
  const { now, orders, reachable, since, days = CALENDAR } = input;
  const today = indiaDay(now);
  // A shop whose first order is less than about ten months old has no last year to compare with.
  const firstYear = !since || since > addDays(today, -FIRST_YEAR_DAYS);
  const ahead = days.filter((d) => d.date >= addDays(today, RADAR_FROM) && d.date <= addDays(today, RADAR_TO)).toSorted((x, y) => x.date.localeCompare(y.date));
  const cards: RadarCard[] = ahead.map((d) => {
    const before = days.find((x) => x.key === d.key && x.date.slice(0, 4) === String(Number(d.date.slice(0, 4)) - 1));
    return {
      key: d.key, name: d.name, date: d.date, days: Math.round((Date.parse(d.date) - Date.parse(today)) / DAY_MS), approximate: d.approximate, source: d.source,
      last: before ? { date: before.date, source: before.source, ...lastYear(orders, before.date, reachable) } : null,
    };
  });
  return { firstYear, cards: firstYear ? cards : cards.filter((c) => c.last && c.last.orders >= MIN_ORDERS) };
}

export async function festivalRadar(db: Db, now = new Date()) {
  const [orders, leads, stats] = await Promise.all([db.list("orders"), db.list("leads"), db.leadStats(now)]);
  const optedOut = new Set(stats.filter((s) => s.opted_out).map((s) => s.lead_id));
  const byId = new Map(leads.map((l) => [l.id, l]));
  const since = orders.map((o) => o.created_at).sort()[0] ?? null;
  return radarCards({ now, orders, since: since && indiaDay(new Date(since)), reachable: (id) => Boolean(byId.get(id)) && !reminderBlock(byId.get(id)!, optedOut.has(id)) });
}

/** The group for "Plan a campaign": last year's buyers around the festival who may be messaged. */
export function radarSegment(card: RadarCard) {
  if (!card.last) return null;
  return {
    name: `Bought around ${card.name} ${card.last.date.slice(0, 4)}`.slice(0, 80),
    filter: { bought: { from: card.last.from, to: card.last.to }, reachable: true as const },
    goal: `Win repeat orders for ${card.name} on ${new Date(card.date).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })} from customers who ordered around it last year`,
  };
}

/** Makes (or reuses) the radar card's group, so the campaign builder can start from it. */
export async function planFromRadar(db: Db, key: string, now = new Date()) {
  const card = (await festivalRadar(db, now)).cards.find((c) => c.key === key);
  const plan = card && radarSegment(card);
  if (!plan) return null;
  const [had] = await db.list("segments", { eq: { name: plan.name } });
  const segment = had ?? (await db.insert("segments", [{ name: plan.name, filter: plan.filter }]))[0];
  return { segment_id: segment.id, goal: plan.goal };
}
