/**
 * Where the shop loses money, in rupees that trace back to rows. Each leak names its definition,
 * how many cases it rests on, the rows behind it and one fix that links to where it is done.
 */
import type { Db } from "@/lib/data/provider";
import type { Lead } from "@/lib/data/types";
import { label, lostReason, money } from "@/lib/format";
import {
  conversionBySource, costPerOrder, lostReasons, MIN_N, quoteWinRate, repeatRate, responseTimeEffect, revenueByOccasion, unfollowedQuotes, type Metric,
} from "@/lib/metrics";
import { CALENDAR } from "./radar";
import { quietLeads } from "./followups";
import { listLeads } from "./leads";

/** A smaller gap in conversion between fast and slow replies is not shown as a leak. */
export const MIN_GAP = 0.1;

export type LeakRow = { id: string; name: string; rupees: number; note: string; href: string };
export type Leak = {
  key: "unfollowed_quotes" | "slow_replies" | "lost_on_price" | "unpaid" | "quiet_leads" | "idle_spend";
  /** What each row is, for "3 quotes". */
  noun: "lead" | "quote" | "order" | "campaign";
  title: string; rupees: number; n: number; definition: string; rows: LeakRow[]; fix: { label: string; href: string };
};

/** Everything the metrics need, read once. */
export async function shopRows(db: Db, now: Date) {
  const [leads, quotes, items, orders, campaigns, metrics, activities, messages, conversations, sequences] = await Promise.all([
    listLeads(db, now), db.list("quotes"), db.list("quote_items"), db.list("orders"), db.list("campaigns"), db.list("campaign_metrics"),
    db.list("lead_activities"), db.list("messages"), db.list("conversations"), db.list("sequences"),
  ]);
  const at = now.toISOString();
  // What the shop sent: chat messages out, and messages logged on the timeline.
  const leadOf = new Map(conversations.map((c) => [c.id, c.lead_id]));
  const firstOut = new Map<string, string>(), lastOut = new Map<string, string>();
  const out = (lead: string | undefined | null, when: string) => {
    if (!lead || when > at) return;
    if (!firstOut.has(lead) || when < firstOut.get(lead)!) firstOut.set(lead, when);
    if (!lastOut.has(lead) || when > lastOut.get(lead)!) lastOut.set(lead, when);
  };
  for (const a of activities) if (a.type === "message_sent") out(a.lead_id, a.occurred_at);
  for (const m of messages) if (m.direction === "out") out(leadOf.get(m.conversation_id), m.sent_at);
  return { leads, quotes, items, orders, campaigns, metrics, sequences, firstOut, lastOut, now };
}
type Rows = Awaited<ReturnType<typeof shopRows>>;

export const METRICS = {
  conversion_by_source: (r: Rows) => conversionBySource(r.leads),
  response_time: (r: Rows) => responseTimeEffect(r.leads, r.firstOut, r.now),
  quote_win_rate: (r: Rows) => quoteWinRate(r.quotes, r.items),
  unfollowed_quotes: (r: Rows) => unfollowedQuotes(r.quotes, r.lastOut, r.now),
  lost_reasons: (r: Rows) => lostReasons(r.leads),
  repeat_rate: (r: Rows) => repeatRate(r.orders, r.now),
  revenue_by_occasion: (r: Rows) => revenueByOccasion(r.orders, CALENDAR, r.now),
  cost_per_order: (r: Rows) => costPerOrder(r.campaigns, r.metrics, r.leads),
} satisfies Record<string, (r: Rows) => Metric>;
export type MetricName = keyof typeof METRICS;

const leadRow = (l: Lead, note: string): LeakRow => ({ id: l.id, name: l.name, rupees: l.est_value, note, href: `/leads/${l.id}` });
const total = (rows: LeakRow[]) => rows.reduce((t, r) => t + r.rupees, 0);

export function findLeaks(r: Rows): Leak[] {
  const name = new Map(r.leads.map((l) => [l.id, l]));
  const leaks: Leak[] = [];

  const quotes = unfollowedQuotes(r.quotes, r.lastOut, r.now);
  const quoteRows = quotes.quotes.map((q) => ({ id: q.id, name: name.get(q.lead_id)?.name ?? "A lead", rupees: q.total, note: `quote sent ${q.sent_at!.slice(0, 10)}`, href: `/leads/${q.lead_id}` }));
  leaks.push({ key: "unfollowed_quotes", noun: "quote", title: "Quotes nobody followed up", rupees: total(quoteRows), n: quotes.n, definition: quotes.definition, rows: quoteRows, fix: { label: "Nudge them from Today", href: "/today" } });

  // Only when replying within the hour has measurably done better here.
  const reply = responseTimeEffect(r.leads, r.firstOut, r.now);
  const fast = reply.breakdown.find((b) => b.key === "under 1 hour");
  const slowCases = reply.breakdown.filter((b) => b.key !== "under 1 hour");
  const slowN = slowCases.reduce((t, b) => t + b.n, 0), slowWon = slowCases.reduce((t, b) => t + b.hits, 0);
  if (fast?.rate != null && slowN >= MIN_N && fast.rate - slowWon / slowN >= MIN_GAP) {
    const slow = r.leads.filter((l) => l.status === "lost" && (!r.firstOut.has(l.id) || Date.parse(r.firstOut.get(l.id)!) - Date.parse(l.created_at) > 3_600_000));
    const rows = slow.map((l) => leadRow(l, r.firstOut.has(l.id) ? "first reply after an hour" : "never replied to"));
    leaks.push({
      key: "slow_replies", noun: "lead", title: "Leads lost after a slow first reply", rupees: total(rows), n: reply.n, rows,
      definition: `Lost leads whose first reply took over an hour, or never came. Here ${Math.round(fast.rate * 100)}% of ${fast.n} leads answered within the hour bought, against ${Math.round((slowWon / slowN) * 100)}% of ${slowN} answered later. That is what happened here, not proof that speed caused it.`,
      fix: { label: "Answer new enquiries first, from Today", href: "/today" },
    });
  }

  const price = r.leads.filter((l) => l.status === "lost" && l.lost_reason === "price").map((l) => leadRow(l, lostReason("price")));
  leaks.push({ key: "lost_on_price", noun: "lead", title: "Leads lost on price", rupees: total(price), n: lostReasons(r.leads).n, rows: price, definition: "Lost leads whose recorded reason is price, at the value they had when lost.", fix: { label: "Review your prices", href: "/profile" } });

  const unpaid = r.orders.filter((o) => o.status === "delivered" && o.total > o.paid)
    .map((o) => ({ id: o.id, name: name.get(o.lead_id)?.name ?? "A customer", rupees: o.total - o.paid, note: `${money(o.paid)} of ${money(o.total)} paid`, href: "/orders" }));
  leaks.push({ key: "unpaid", noun: "order", title: "Delivered but not fully paid", rupees: total(unpaid), n: r.orders.filter((o) => o.status === "delivered").length, rows: unpaid, definition: "The balance still due on orders already delivered.", fix: { label: "Ask for the balance from Orders", href: "/orders" } });

  const quiet = quietLeads(r.leads, r.sequences, r.now).map((l) => leadRow(l, `${label(l.status)}, no follow-up planned`));
  leaks.push({ key: "quiet_leads", noun: "lead", title: "Open leads gone quiet", rupees: total(quiet), n: r.leads.filter((l) => l.status !== "won" && l.status !== "lost").length, rows: quiet, definition: "Open leads with no message for three days and no follow-up planned, at their estimated value.", fix: { label: "Plan follow-ups", href: "/followups" } });

  const cost = costPerOrder(r.campaigns, r.metrics, r.leads);
  const idle = cost.breakdown.filter((b) => b.n === 0).map((b) => {
    const c = r.campaigns.find((x) => x.name === b.key)!;
    return { id: c.id, name: c.name, rupees: b.rupees!, note: "spent, no orders yet", href: `/campaigns/${c.id}` };
  });
  leaks.push({ key: "idle_spend", noun: "campaign", title: "Campaign spend with no orders", rupees: total(idle), n: cost.breakdown.length, rows: idle, definition: "Logged spend on campaigns that have not brought a won lead.", fix: { label: "Look at the campaign", href: "/campaigns" } });

  return leaks.filter((l) => l.rupees > 0).sort((a, b) => b.rupees - a.rupees).slice(0, 5)
    .map((l) => ({ ...l, rows: l.rows.toSorted((a, b) => b.rupees - a.rupees) }));
}

export async function leakReport(db: Db, now = new Date()) {
  const rows = await shopRows(db, now);
  return { leaks: findLeaks(rows), reply: METRICS.response_time(rows), sources: METRICS.conversion_by_source(rows), reasons: METRICS.lost_reasons(rows) };
}
