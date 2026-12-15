/**
 * After the sale: customer groups from orders, referral links, review requests and
 * personal occasions. Rules in code, no AI and no model.
 */
import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import type { Business, CustomerGroup, Lead, Occasion, Order } from "@/lib/data/types";
import { median } from "@/lib/scoring/stage-rates";
import { addDays, DAY_MS, indiaDay } from "@/lib/time";

/** One customer's orders, added up. Cancelled orders don't count. */
export type CustomerStats = { lead_id: string; orders: number; spend: number; first: string; last: string; lastOrder: string; medianGap: number | null };

export function customerStats(orders: Order[]): Map<string, CustomerStats> {
  const byLead = Map.groupBy(orders.filter((o) => o.status !== "cancelled"), (o) => o.lead_id);
  return new Map([...byLead].map(([lead_id, list]) => {
    const sorted = list.toSorted((x, y) => x.created_at.localeCompare(y.created_at));
    const gaps = sorted.slice(1).map((o, i) => (Date.parse(o.created_at) - Date.parse(sorted[i].created_at)) / DAY_MS);
    return [lead_id, {
      lead_id, orders: sorted.length, spend: sorted.reduce((t, o) => t + o.total, 0), first: sorted[0].created_at, last: sorted.at(-1)!.created_at, lastOrder: sorted.at(-1)!.id,
      medianGap: gaps.length ? gaps.toSorted((x, y) => x - y)[Math.floor((gaps.length - 1) / 2)] : null,
    }];
  }));
}

const daysSince = (iso: string, now: Date) => (now.getTime() - Date.parse(iso)) / DAY_MS;

/** A repeat buyer is overdue once 1.5 times their usual gap between orders has passed. */
export const OVERDUE_FACTOR = 1.5;
export const isOverdue = (s: CustomerStats, now: Date) => s.orders >= 2 && s.medianGap !== null && daysSince(s.last, now) > OVERDUE_FACTOR * Math.max(s.medianGap, 1);

/** Recency, frequency and spend, 1 to 3 each. Spend is against the shop's middle customer. */
export function rfm(s: CustomerStats, now: Date, middleSpend: number) {
  const days = daysSince(s.last, now);
  return {
    r: days <= 14 ? 3 : days <= 45 ? 2 : 1,
    f: Math.min(s.orders, 3),
    m: s.spend >= 2 * middleSpend ? 3 : s.spend >= middleSpend ? 2 : 1,
  };
}

/** The first rule that fits names the group. */
export function groupFor(s: CustomerStats, now: Date, middleSpend: number): CustomerGroup {
  const { r, f, m } = rfm(s, now, middleSpend);
  if (f >= 2 && (r === 1 || isOverdue(s, now))) return "at_risk";
  if (f >= 2 && r === 3 && (f === 3 ? m >= 2 : m === 3)) return "champions";
  if (f >= 2) return "loyal";
  return r === 3 ? "promising" : r === 2 ? "one_time" : "lost";
}

export const GROUPS: Record<CustomerGroup, { name: string; means: string }> = {
  champions: { name: "Champions", means: "Ordered again in the last two weeks, and spend at least as much as your middle customer" },
  loyal: { name: "Loyal", means: "Ordered more than once and not overdue" },
  promising: { name: "Promising", means: "One order, in the last two weeks" },
  at_risk: { name: "At risk", means: "Ordered more than once, but it's well past their usual gap, or 45 days since the last" },
  one_time: { name: "One-time", means: "One order, two to six weeks ago" },
  lost: { name: "Lost", means: "One order, more than 45 days ago" },
};

/** Every customer's group. Leads with no order aren't customers yet. */
export function customerGroups(orders: Order[], now: Date) {
  const stats = customerStats(orders);
  const middle = median([...stats.values()].map((s) => s.spend)) ?? 0;
  return new Map([...stats].map(([lead, s]) => [lead, { ...s, group: groupFor(s, now, middle) }]));
}

/** What segments need beyond the lead row: each customer's group, order days and opt-outs. */
export type SegmentContext = { groups: Map<string, CustomerGroup>; orderDays: Map<string, string[]>; optedOut: Set<string> };
export const NO_CONTEXT: SegmentContext = { groups: new Map(), orderDays: new Map(), optedOut: new Set() };

export async function segmentContext(db: Db, now = new Date()): Promise<SegmentContext> {
  const [orders, stats] = await Promise.all([db.list("orders"), db.leadStats(now)]);
  const live = orders.filter((o) => o.status !== "cancelled");
  return {
    groups: new Map([...customerGroups(orders, now)].map(([lead, g]) => [lead, g.group])),
    orderDays: new Map([...Map.groupBy(live, (o) => o.lead_id)].map(([lead, list]) => [lead, list.map((o) => indiaDay(new Date(o.created_at)))])),
    optedOut: new Set(stats.filter((s) => s.opted_out).map((s) => s.lead_id)),
  };
}

/** Who can get reorder and occasion reminders, and why not. */
export function reminderBlock(lead: Pick<Lead, "marketing_ok">, optedOut: boolean): string | null {
  if (optedOut) return "Asked not to be contacted";
  if (!lead.marketing_ok) return "Hasn't agreed to offers and reminders";
  return null;
}

/** The groups with their counts and how many of each can get reminders. */
export async function groupSummary(db: Db, now = new Date()) {
  const [orders, leads, stats] = await Promise.all([db.list("orders"), db.list("leads"), db.leadStats(now)]);
  const groups = customerGroups(orders, now);
  const optedOut = new Set(stats.filter((s) => s.opted_out).map((s) => s.lead_id));
  const leadById = new Map(leads.map((l) => [l.id, l]));
  return (Object.keys(GROUPS) as CustomerGroup[]).map((group) => {
    const members = [...groups.values()].filter((g) => g.group === group).flatMap((g) => leadById.get(g.lead_id) ?? []);
    const blocked = members.filter((l) => reminderBlock(l, optedOut.has(l.id)));
    return { group, ...GROUPS[group], count: members.length, reachable: members.length - blocked.length, spend: members.reduce((t, l) => t + groups.get(l.id)!.spend, 0) };
  });
}

// Referral codes: six letters and digits, without ones that look alike (I, O, 0, 1).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REFERRAL_CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** The customer's code, made the first time it is needed. */
export async function referralCode(db: Db, leadId: string, make = newCode) {
  const [had] = await db.list("referral_codes", { eq: { lead_id: leadId } });
  if (had) return had.code;
  for (let tries = 0; tries < 5; tries++) {
    try {
      const [row] = await db.insert("referral_codes", [{ lead_id: leadId, code: make() }]);
      return row.code;
    } catch (error) {
      // Codes are unique across every shop. Another try with a new code nearly always works.
      const [mine] = await db.list("referral_codes", { eq: { lead_id: leadId } });
      if (mine) return mine.code;
      if (tries === 4) throw error;
    }
  }
  throw new Error("No referral code could be made.");
}

export const referralLink = (business: Pick<Business, "public_slug">, code: string, origin: string) => `${origin.replace(/\/$/, "")}/f/${business.public_slug}?r=${code}`;

/** What one customer's link brought in. */
export async function referralStats(db: Db, leadId: string) {
  const referred = await db.list("leads", { eq: { referred_by: leadId } });
  const orders = referred.length ? (await db.list("orders", { in: { lead_id: referred.map((l) => l.id) } })).filter((o) => o.status !== "cancelled") : [];
  return { enquiries: referred.length, orders: orders.length, rupees: orders.reduce((t, o) => t + o.total, 0), leads: referred.map((l) => ({ id: l.id, name: l.name, status: l.status })) };
}

/** The owner asked for a review on an order. Asking twice keeps the first time. */
export async function askReview(db: Db, order: Pick<Order, "id" | "lead_id">, now = new Date()) {
  const [had] = await db.list("review_requests", { eq: { order_id: order.id } });
  if (had) return had;
  const [row] = await db.insert("review_requests", [{ lead_id: order.lead_id, order_id: order.id, asked_at: now.toISOString() }]);
  return row;
}

/** The owner says the customer left the review. There is no way to check it. */
export async function markReviewed(db: Db, id: string, now = new Date()) {
  const request = await db.get("review_requests", id);
  if (!request) return null;
  return request.said_done_at ? request : db.update("review_requests", id, { said_done_at: now.toISOString() });
}

// Occasions.
const YEARLY = /birthday|anniversary|janam ?din|saalgirah|salgirah|जन्मदिन|सालगिरह|वर्षगांठ/i;
/** Birthdays and anniversaries come every year. Weddings and fests are once. */
export const recursYearly = (name: string) => YEARLY.test(name);

/** The next day it falls on, today included, or null once a one-off has passed. */
export function nextOn(o: Pick<Occasion, "date" | "recurring">, today: string): string | null {
  if (!o.recurring) return o.date >= today ? o.date : null;
  const [y] = today.split("-").map(Number);
  const md = o.date.slice(5);
  // 29 February falls on 28 February in other years.
  const on = (year: number) => { const d = `${year}-${md}`; return md === "02-29" && !(year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? `${year}-02-28` : d; };
  return on(y) >= today ? on(y) : on(y + 1);
}

/** Days from today to the occasion's next day. */
export const daysUntil = (day: string, today: string) => Math.round((Date.parse(day) - Date.parse(today)) / DAY_MS);

/** Reminders for an occasion start this many days before. */
export const OCCASION_LEAD_DAYS = 21;

export const occasionSchema = z.object({
  name: z.string().trim().min(1, "Say what it is").max(160),
  date: z.iso.date("Choose a date"),
  recurring: z.boolean().optional(),
});

export async function addOccasion(db: Db, leadId: string, input: z.infer<typeof occasionSchema>, extra: { source?: Occasion["source"]; created_from_extraction?: string | null } = {}) {
  const lead = await db.get("leads", leadId);
  if (!lead) return null;
  const [row] = await db.insert("occasions", [{ lead_id: leadId, name: input.name, date: input.date, recurring: input.recurring ?? recursYearly(input.name), source: extra.source ?? "owner", created_from_extraction: extra.created_from_extraction ?? null }]);
  return row;
}

export async function removeOccasion(db: Db, id: string) {
  // The shop's own rows only: a shared calendar date never comes through a business's database.
  if (!(await db.get("occasions", id))) return null;
  await db.remove("occasions", id);
  return { ok: true };
}

/** Everything the lead page shows after a sale. */
export async function afterSale(db: Db, lead: Lead, now = new Date()) {
  const [orders, reviews, occasions, codes, referral, stats] = await Promise.all([
    db.list("orders"), db.list("review_requests", { eq: { lead_id: lead.id } }), db.list("occasions", { eq: { lead_id: lead.id } }),
    db.list("referral_codes", { eq: { lead_id: lead.id } }), referralStats(db, lead.id), db.leadStats(now),
  ]);
  const customer = customerGroups(orders, now).get(lead.id) ?? null;
  const mine = orders.filter((o) => o.lead_id === lead.id).toSorted((x, y) => y.created_at.localeCompare(x.created_at));
  const referrer = lead.referred_by ? await db.get("leads", lead.referred_by) : null;
  const today = indiaDay(now);
  return {
    customer, orders: mine, reviews, code: codes[0]?.code ?? null, referral,
    referrer: referrer && { id: referrer.id, name: referrer.name },
    occasions: occasions.map((o) => { const next = nextOn(o, today); return { ...o, next, inDays: next ? daysUntil(next, today) : null }; }).toSorted((x, y) => (x.next ?? "9").localeCompare(y.next ?? "9")),
    block: reminderBlock(lead, stats.some((s) => s.lead_id === lead.id && s.opted_out)),
    soon: addDays(today, OCCASION_LEAD_DAYS),
  };
}
