/**
 * This week against last week, for the Today screen's second tab. Every number is
 * counted by code from rows. Rates show how many cases they rest on, with a 90% range,
 * and are hidden below MIN_RATE_N cases.
 */
import type { Db } from "@/lib/data/provider";
import { exactRange } from "@/lib/scoring/stage-rates";
import { addDays, DAY_MS, indiaDay } from "@/lib/time";

export const MIN_RATE_N = 10;

export type WeekRate = { label: string; definition: string; now: { successes: number; n: number; rate: number | null; low: number | null; high: number | null }; before: { successes: number; n: number; rate: number | null } };
export type WeekCount = { label: string; now: number; before: number; money?: boolean };

/** successes of n, with its exact 90% range. Null below the minimum. */
function shown(successes: number, n: number) {
  if (n < MIN_RATE_N) return { successes, n, rate: null, low: null, high: null };
  return { successes, n, rate: successes / n, ...exactRange(successes, n) };
}

export async function weekView(db: Db, now = new Date()) {
  const [leads, activities, messages, conversations, quotes, orders, events] = await Promise.all([
    db.list("leads"), db.list("lead_activities", { eq: { type: "message_sent" }, order: { by: "occurred_at" } }),
    db.list("messages", { eq: { direction: "out" }, order: { by: "sent_at" } }), db.list("conversations"),
    db.list("quotes"), db.list("orders"), db.list("order_events", { eq: { kind: "payment" } }),
  ]);
  const t = now.getTime();
  const iso = (ms: number) => new Date(ms).toISOString();
  const windows = { now: [iso(t - 7 * DAY_MS), iso(t)], before: [iso(t - 14 * DAY_MS), iso(t - 7 * DAY_MS)] } as const;
  const inside = (at: string | null | undefined, w: readonly [string, string]) => Boolean(at && at >= w[0] && at < w[1]);

  // First reply: the earliest message the shop sent, by chat or logged.
  const leadOf = new Map(conversations.map((c) => [c.id, c.lead_id]));
  const firstOut = new Map<string, string>();
  const earlier = (lead: string | undefined, at: string) => { if (lead && at <= iso(t) && (!firstOut.has(lead) || at < firstOut.get(lead)!)) firstOut.set(lead, at); };
  for (const a of activities) earlier(a.lead_id, a.occurred_at);
  for (const m of messages) earlier(leadOf.get(m.conversation_id), m.sent_at);

  const firstPaid = new Map<string, string>();
  for (const e of events.toSorted((x, y) => x.at.localeCompare(y.at))) if (!firstPaid.has(e.order_id)) firstPaid.set(e.order_id, e.at);

  const rates = (w: readonly [string, string]) => {
    const replied = leads.filter((l) => inside(l.created_at, w) && firstOut.has(l.id));
    const fast = replied.filter((l) => Date.parse(firstOut.get(l.id)!) - Date.parse(l.created_at) <= 3_600_000).length;
    const decided = quotes.filter((q) => inside(q.decided_at ?? (q.status === "expired" ? `${q.valid_until}T18:29:59.999Z` : null), w));
    const ordered = orders.filter((o) => inside(o.created_at, w) && Date.parse(o.created_at) + 2 * DAY_MS <= t);
    const paidFast = ordered.filter((o) => firstPaid.has(o.id) && Date.parse(firstPaid.get(o.id)!) - Date.parse(o.created_at) <= 2 * DAY_MS).length;
    return [[fast, replied.length], [decided.filter((q) => q.status === "accepted").length, decided.length], [paidFast, ordered.length]] as const;
  };
  const [thisWeek, lastWeek] = [rates(windows.now), rates(windows.before)];
  const LABELS = [
    ["First reply within an hour", "Of new leads this week who got a reply, how many got it within an hour of writing."],
    ["Quotes accepted", "Of quotes decided this week (accepted, declined or run out), how many were accepted."],
    ["Advance within two days", "Of orders at least two days old, how many had a payment within two days."],
  ] as const;
  const weekRates: WeekRate[] = LABELS.map(([label, definition], i) => ({
    label, definition, now: shown(...thisWeek[i]), before: (({ successes, n, rate }) => ({ successes, n, rate }))(shown(...lastWeek[i])),
  }));

  const count = (rows: { at: string | null | undefined; value?: number }[], w: readonly [string, string]) => rows.filter((r) => inside(r.at, w)).reduce((s, r) => s + (r.value ?? 1), 0);
  const both = (label: string, rows: { at: string | null | undefined; value?: number }[], money = false): WeekCount => ({ label, now: count(rows, windows.now), before: count(rows, windows.before), money });
  const counts = [
    both("New leads", leads.map((l) => ({ at: l.created_at }))),
    both("Quotes sent", quotes.map((q) => ({ at: q.sent_at }))),
    both("Orders", orders.filter((o) => o.status !== "cancelled").map((o) => ({ at: o.created_at }))),
    both("Collected", events.map((e) => ({ at: e.at, value: e.amount ?? 0 })), true),
  ];

  // Quotes at risk: still open, and either quiet for two days or running out within two.
  const today = indiaDay(now);
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const atRisk = quotes.filter((q) => (q.status === "sent" || q.status === "viewed") && q.valid_until >= today
    && (q.valid_until <= addDays(today, 2) || (q.sent_at && t - Date.parse(q.sent_at) >= 2 * DAY_MS)))
    .flatMap((q) => { const lead = leadById.get(q.lead_id); return lead ? [{ id: q.id, total: q.total, valid_until: q.valid_until, sent_at: q.sent_at, viewed: Boolean(q.viewed_at), lead: { id: lead.id, name: lead.name } }] : []; })
    .toSorted((x, y) => y.total - x.total);

  return { rates: weekRates, counts, atRisk, atRiskTotal: atRisk.reduce((s, q) => s + q.total, 0) };
}
