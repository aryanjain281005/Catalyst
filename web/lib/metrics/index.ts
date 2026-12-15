/**
 * Business numbers as pure functions of rows. Each returns its value, the number of cases
 * behind it, a breakdown and a plain definition. Rates from fewer than MIN_N cases are null:
 * the screen says "not enough data" instead.
 */
import type { CampaignMetric, Lead, LostReason, Order, Quote, QuoteItem } from "@/lib/data/types";
import type { CalendarDay } from "@/lib/services/radar";
import { addDays, DAY_MS, indiaDay } from "@/lib/time";

export const MIN_N = 10;

export type Row = { key: string; n: number; hits: number; rate: number | null; rupees?: number };
export type Metric = { value: number | null; n: number; breakdown: Row[]; definition: string };

export const rate = (hits: number, n: number) => (n >= MIN_N ? hits / n : null);
const row = (key: string, n: number, hits: number, rupees?: number): Row => ({ key, n, hits, rate: rate(hits, n), ...(rupees !== undefined && { rupees }) });
const closed = (l: Lead) => l.status === "won" || l.status === "lost";

/** Of closed leads from each source, how many bought. */
export function conversionBySource(leads: Lead[]): Metric {
  const done = leads.filter(closed);
  const by = Map.groupBy(done, (l) => l.source);
  return {
    value: rate(done.filter((l) => l.status === "won").length, done.length), n: done.length,
    breakdown: [...by].map(([source, list]) => row(source, list.length, list.filter((l) => l.status === "won").length)).sort((a, b) => b.n - a.n),
    definition: "Of leads that were won or lost, the share that were won, by where they came from.",
  };
}

export const REPLY_BUCKETS = [["under 1 hour", 1], ["1 to 6 hours", 6], ["6 to 24 hours", 24], ["later", Infinity]] as const;

/** Leads old enough to have decided: at least this many days since they wrote. */
export const SETTLE_DAYS = 14;

/** The share of settled leads that bought, by how long the first reply took. Leads never replied to are counted on their own. */
export function responseTimeEffect(leads: Lead[], firstOut: Map<string, string>, now: Date): Metric {
  const cutoff = now.getTime() - SETTLE_DAYS * DAY_MS;
  const settled = leads.filter((l) => Date.parse(l.created_at) <= cutoff);
  const hours = (l: Lead) => (firstOut.has(l.id) ? (Date.parse(firstOut.get(l.id)!) - Date.parse(l.created_at)) / 3_600_000 : null);
  const bucket = (h: number | null) => (h === null ? "never" : REPLY_BUCKETS.find(([, max]) => h <= max)![0]);
  const by = Map.groupBy(settled, (l): string => bucket(hours(l)));
  const keys: string[] = [...REPLY_BUCKETS.map(([k]) => k), "never"];
  const fast = by.get("under 1 hour") ?? [];
  return {
    value: rate(fast.filter((l) => l.status === "won").length, fast.length), n: settled.length,
    breakdown: keys.filter((k) => by.has(k)).map((k) => row(k, by.get(k)!.length, by.get(k)!.filter((l) => l.status === "won").length)),
    definition: `Of leads that wrote at least ${SETTLE_DAYS} days ago, the share that bought, by how long the shop took to send its first message. The value is the share for replies within an hour.`,
  };
}

export const PRICE_BANDS = [["under ₹1,000", 1000], ["₹1,000 to ₹5,000", 5000], ["over ₹5,000", Infinity]] as const;
const decided = (q: Quote) => q.status === "accepted" || q.status === "declined" || q.status === "expired";

/** Of quotes the customer answered or let run out, how many were accepted, overall, by product and by price band. */
export function quoteWinRate(quotes: Quote[], items: QuoteItem[]): Metric & { byProduct: Row[] } {
  const done = quotes.filter(decided);
  const first = new Map([...Map.groupBy(items, (i) => i.quote_id)].map(([q, list]) => [q, list.toSorted((a, b) => a.position - b.position)[0].description]));
  const rows = (groups: Map<string, Quote[]>) => [...groups].map(([k, list]) => row(k, list.length, list.filter((q) => q.status === "accepted").length, list.reduce((t, q) => t + q.total, 0)));
  const band = (q: Quote) => PRICE_BANDS.find(([, max]) => q.total < max)![0];
  return {
    value: rate(done.filter((q) => q.status === "accepted").length, done.length), n: done.length,
    breakdown: PRICE_BANDS.map(([k]) => k as string).flatMap((k) => rows(Map.groupBy(done, band)).filter((r) => r.key === k)),
    byProduct: rows(Map.groupBy(done, (q) => first.get(q.id) ?? "no lines")).sort((a, b) => b.n - a.n),
    definition: "Of quotes that were accepted, declined or ran out, the share accepted. Product is the quote's first line.",
  };
}

/** Quotes still open, sent over two days ago, with nothing sent to the customer since. */
export function unfollowedQuotes(quotes: Quote[], lastOut: Map<string, string>, now: Date): Metric & { quotes: Quote[] } {
  const cutoff = new Date(now.getTime() - 2 * DAY_MS).toISOString();
  const open = quotes.filter((q) => (q.status === "sent" || q.status === "viewed") && q.sent_at && q.sent_at <= cutoff);
  const left = open.filter((q) => !((lastOut.get(q.lead_id) ?? "") > q.sent_at!));
  return {
    value: left.reduce((t, q) => t + q.total, 0), n: open.length, quotes: left,
    breakdown: [row("not followed up", open.length, left.length, left.reduce((t, q) => t + q.total, 0))],
    definition: "Rupees in quotes that are still open, were sent more than two days ago, and have had no message to the customer since.",
  };
}

/** Lost leads by the reason recorded, with what they were worth. */
export function lostReasons(leads: Lead[]): Metric {
  const lost = leads.filter((l) => l.status === "lost");
  const by = Map.groupBy(lost, (l) => (l.lost_reason ?? "not recorded") as LostReason | "not recorded");
  return {
    value: lost.reduce((t, l) => t + l.est_value, 0), n: lost.length,
    breakdown: [...by].map(([k, list]) => ({ ...row(k, lost.length, list.length), rupees: list.reduce((t, l) => t + l.est_value, 0) })).sort((a, b) => b.rupees! - a.rupees!),
    definition: "Leads marked lost, by the reason on the lead, with the value they had when lost. The rate is the share of all lost leads.",
  };
}

/** Of customers whose first order is at least 30 days old, how many ordered again. */
export function repeatRate(orders: Order[], now: Date): Metric {
  const live = orders.filter((o) => o.status !== "cancelled");
  const by = Map.groupBy(live, (o) => o.lead_id);
  const settled = [...by.values()].filter((list) => list.some((o) => now.getTime() - Date.parse(o.created_at) >= 30 * DAY_MS));
  const again = settled.filter((list) => list.length >= 2).length;
  return {
    value: rate(again, settled.length), n: settled.length, breakdown: [row("ordered again", settled.length, again)],
    definition: "Of customers whose first order was at least 30 days ago, the share with two or more orders. Cancelled orders don't count.",
  };
}

/** Order rupees within ten days of each past festival. An order near two festivals counts for both. */
export function revenueByOccasion(orders: Order[], days: CalendarDay[], now: Date): Metric {
  const today = indiaDay(now);
  const live = orders.filter((o) => o.status !== "cancelled");
  const rows = days.filter((d) => d.date <= today).map((d) => {
    const hit = live.filter((o) => { const on = indiaDay(new Date(o.created_at)); return on >= addDays(d.date, -10) && on <= addDays(d.date, 10); });
    return { key: `${d.name} ${d.date.slice(0, 4)}`, n: hit.length, hits: hit.length, rate: null, rupees: hit.reduce((t, o) => t + o.total, 0) };
  }).filter((r) => r.n > 0).sort((a, b) => b.rupees - a.rupees);
  return { value: rows.reduce((t, r) => t + r.rupees, 0), n: rows.reduce((t, r) => t + r.n, 0), breakdown: rows, definition: "Rupees from orders placed within ten days either side of each festival so far." };
}

/** Logged spend per order, for campaigns with spend logged. An order is a won lead the campaign brought. */
export function costPerOrder(campaigns: { id: string; name: string }[], metrics: CampaignMetric[], leads: Lead[]): Metric {
  const rows = campaigns.flatMap((c) => {
    const spend = metrics.filter((x) => x.campaign_id === c.id).reduce((t, x) => t + Number(x.spend), 0);
    const orders = leads.filter((l) => l.campaign_id === c.id && l.status === "won").length;
    return spend > 0 ? [{ key: c.name, n: orders, hits: orders, rate: null, rupees: spend }] : [];
  });
  const spend = rows.reduce((t, r) => t + r.rupees, 0), orders = rows.reduce((t, r) => t + r.n, 0);
  return {
    value: orders ? Math.round(spend / orders) : null, n: orders,
    breakdown: rows.map((r) => ({ ...r, rate: r.n ? Math.round(r.rupees / r.n) : null })),
    definition: "Campaign spend logged in metrics, divided by the won leads that campaign brought. In the breakdown, rupees is the spend and rate the spend per order.",
  };
}
