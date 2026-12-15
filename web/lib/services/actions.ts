/**
 * Today: the few things most likely to bring in money, worked out by code from the
 * shop's own rows. Each rule is a plain function of the rows and the clock, so it can
 * be tested with a fixed time. Nothing here calls AI or sends anything.
 */
import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import type { Action, ActionKind, Business, Evidence, Language, Lead, Occasion, LeadActivity, Order, OrderEvent, Quote, Sequence } from "@/lib/data/types";
import { day, label, money } from "@/lib/format";
import { ORDER_LABEL } from "@/lib/quote-view";
import { advanceOf } from "@/lib/quote-math";
import { binOf, median, PRIORS, rateFor, smoothedRate, type Outcome, type Rate } from "@/lib/scoring/stage-rates";
import { askReview, customerStats, daysUntil, isOverdue, nextOn, OCCASION_LEAD_DAYS, referralCode, referralLink, reminderBlock } from "./after-sale";
import { addDays, DAY_MS, indiaDay, indiaTime } from "@/lib/time";
import { Refused } from "@/lib/errors";
import { cardMessage } from "./action-messages";
import { quietLeads } from "./followups";
import { listLeads, type ScoredLead } from "./leads";

const HOUR = 3_600_000;

/** Everything the rules look at. */
export type ActionState = {
  now: Date;
  leads: ScoredLead[];
  quotes: Quote[];
  orders: Order[];
  events: OrderEvent[];
  sequences: Sequence[];
  /** When each lead last wrote to the shop, and their first words if it was a chat. */
  lastIn: Map<string, string>;
  firstIn: Map<string, { at: string; words: string; id: string }>;
  /** When the shop last wrote to each lead, by chat or a logged message. */
  lastOut: Map<string, string>;
  /** Questions a lead asked that the owner hasn't answered yet, newest first. */
  questions: { lead_id: string; question: string; asked_at: string }[];
  /** Closed leads and their outcome, for the chance of a sale. */
  closedAt: Map<string, string>;
  /** Personal occasions of leads. */
  occasions: Occasion[];
  /** Orders the owner already asked a review for. */
  reviewed: Set<string>;
};

export type ActionDraft = Pick<Action, "kind" | "lead_id" | "quote_id" | "order_id" | "expected_inr" | "probability" | "prob_low" | "prob_high" | "evidence" | "due_at" | "dedupe_key">;

/** How likely each kind of thing is to end in money, from the shop's own history. */
export type Chances = {
  enquiry: (lead: Lead, now: Date) => Rate;
  quote: (quote: Quote, lead: Lead, now: Date) => Rate;
  advance: Rate;
  /** The middle order value, for leads with no value of their own. */
  typicalOrder: number;
  /** How often a customer orders again. */
  repeat: Rate;
};

export function chances(state: Pick<ActionState, "leads" | "quotes" | "orders" | "events" | "closedAt" | "now">): Chances {
  const leadOutcomes: Outcome[] = state.leads.map((l) => ({
    start: l.created_at, source: l.source,
    end: l.status === "won" || l.status === "lost" ? state.closedAt.get(l.id) ?? l.converted_at ?? null : null,
    won: l.status === "won" ? true : l.status === "lost" ? false : null,
  })).filter((o) => o.won === null || o.end);
  const sourceOf = new Map(state.leads.map((l) => [l.id, l.source]));
  const quoteOutcomes: Outcome[] = state.quotes.filter((q) => q.sent_at).map((q) => ({
    start: q.sent_at!, source: sourceOf.get(q.lead_id),
    end: q.decided_at ?? (q.status === "expired" ? `${q.valid_until}T18:29:59.999Z` : null),
    won: q.status === "accepted" ? true : q.status === "declined" || q.status === "expired" ? false : null,
  }));
  const firstPaid = new Map<string, string>();
  for (const e of state.events) if (e.kind === "payment" && !firstPaid.has(e.order_id)) firstPaid.set(e.order_id, e.at);
  const advanceOutcomes: Outcome[] = state.orders.map((o) => ({
    start: o.created_at, end: firstPaid.get(o.id) ?? (o.status === "cancelled" ? o.updated_at : null),
    won: o.paid > 0 ? true : o.status === "cancelled" ? false : null,
  }));
  const days = (from: string, now: Date) => (now.getTime() - Date.parse(from)) / DAY_MS;
  return {
    enquiry: (lead, now) => rateFor(leadOutcomes, binOf(days(lead.created_at, now)), PRIORS.enquiry, lead.source),
    quote: (quote, lead, now) => rateFor(quoteOutcomes, binOf(days(quote.sent_at ?? quote.created_at, now)), PRIORS.quote, lead.source),
    advance: rateFor(advanceOutcomes, 0, PRIORS.advance),
    // Of customers whose first order is at least a month old, how many ordered again.
    repeat: (() => {
      const settled = [...customerStats(state.orders).values()].filter((c) => state.now.getTime() - Date.parse(c.first) >= 30 * DAY_MS);
      return smoothedRate(settled.filter((c) => c.orders >= 2).length, settled.length, PRIORS.repeat);
    })(),
    typicalOrder: median(state.orders.filter((o) => o.status !== "cancelled").map((o) => o.total)) ?? median(state.leads.filter((l) => l.status === "won").map((l) => l.est_value)) ?? 0,
  };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
/** The chance, its range and what it rests on, kept with the evidence so the card can say it. */
const withOdds = (rate: Rate, amount: number, evidence: Evidence) => ({
  expected_inr: Math.round(rate.mean * amount), probability: round3(rate.mean), prob_low: round3(rate.low), prob_high: round3(rate.high),
  evidence: { ...evidence, basis: { n: rate.n, starting: rate.starting, of: amount } },
});
const flat = (amount: number | null) => ({ expected_inr: amount, probability: null, prob_low: null, prob_high: null });
const open = (l: Lead) => l.status !== "won" && l.status !== "lost";
const reachable = (l: ScoredLead) => !l.opted_out && Boolean(l.phone || l.instagram || (l.email && !l.do_not_email));

type Rule = (state: ActionState, chance: Chances) => ActionDraft[];

/** A lead wrote in the last two days and nobody has answered. The first reply matters most. */
export const newEnquiry: Rule = (s, c) => s.leads.filter((l) => open(l) && reachable(l) && !s.lastOut.has(l.id) && !l.last_contacted_at
  && s.now.getTime() - Date.parse(l.created_at) < 2 * DAY_MS).map((l) => {
  const first = s.firstIn.get(l.id);
  const evidence: Evidence = first
    ? { note: "Wrote", at: first.at, href: `/leads/${l.id}#message-${first.id}`, words: first.words.slice(0, 140) }
    : { note: `Enquiry from ${label(l.source)}`, at: l.created_at, href: `/leads/${l.id}` };
  return { kind: "new_enquiry", lead_id: l.id, quote_id: null, order_id: null, ...withOdds(c.enquiry(l, s.now), l.est_value || c.typicalOrder, evidence), due_at: new Date(Date.parse(l.created_at) + HOUR).toISOString(), dedupe_key: `new_enquiry:${l.id}` };
});

const live = (q: Quote, today: string) => (q.status === "sent" || q.status === "viewed") && q.valid_until >= today;
const expiringSoon = (q: Quote, today: string) => live(q, today) && q.valid_until <= addDays(today, 2);

/** A quote went out two days ago and the customer has said nothing since. */
export const quoteUnanswered: Rule = (s, c) => {
  const today = indiaDay(s.now);
  const leads = new Map(s.leads.map((l) => [l.id, l]));
  return s.quotes.flatMap((q) => {
    const lead = leads.get(q.lead_id);
    if (!lead || !open(lead) || !q.sent_at || !live(q, today) || expiringSoon(q, today)) return [];
    // A nudge since the quote starts the wait again.
    const out = s.lastOut.get(lead.id);
    const since = out && out > q.sent_at ? out : q.sent_at;
    const replied = (s.lastIn.get(lead.id) ?? "") > q.sent_at;
    if (replied || s.now.getTime() - Date.parse(since) < 48 * HOUR) return [];
    const evidence: Evidence = { note: `${money(q.total)} quote sent`, at: q.sent_at, after: q.viewed_at ? ", opened, no reply" : ", not opened yet", href: `/leads/${lead.id}#quotes` };
    return [{ kind: "quote_unanswered", lead_id: lead.id, quote_id: q.id, order_id: null, ...withOdds(c.quote(q, lead, s.now), q.total, evidence), due_at: new Date(Date.parse(since) + 48 * HOUR).toISOString(), dedupe_key: `quote_unanswered:${q.id}:${since}` }];
  });
};

/** A quote stops being valid within two days. */
export const quoteExpiring: Rule = (s, c) => {
  const today = indiaDay(s.now);
  const leads = new Map(s.leads.map((l) => [l.id, l]));
  return s.quotes.flatMap((q) => {
    const lead = leads.get(q.lead_id);
    if (!lead || !open(lead) || !expiringSoon(q, today)) return [];
    const evidence: Evidence = { note: `${money(q.total)} quote sent`, at: q.sent_at, after: `, valid until ${day(q.valid_until)}`, href: `/leads/${lead.id}#quotes` };
    return [{ kind: "quote_expiring", lead_id: lead.id, quote_id: q.id, order_id: null, ...withOdds(c.quote(q, lead, s.now), q.total, evidence), due_at: indiaTime(new Date(`${q.valid_until}T06:30:00Z`), 0, 10).toISOString(), dedupe_key: `quote_expiring:${q.id}:${q.valid_until}` }];
  });
};

/** An order is confirmed but nothing is paid yet. */
export const advanceDue: Rule = (s, c) => {
  const quotes = new Map(s.quotes.map((q) => [q.id, q]));
  return s.orders.filter((o) => o.status === "confirmed" && o.paid === 0 && s.now.getTime() - Date.parse(o.created_at) >= 12 * HOUR).map((o) => {
    const quote = o.quote_id ? quotes.get(o.quote_id) : undefined;
    const advance = advanceOf(o.total, quote?.advance_pct ?? 50);
    const evidence: Evidence = { note: "Confirmed", at: o.created_at, after: `, nothing paid of ${money(o.total)}${o.due_on ? `, due ${day(o.due_on)}` : ""}`, href: `/leads/${o.lead_id}#quotes` };
    return { kind: "advance_due", lead_id: o.lead_id, quote_id: o.quote_id, order_id: o.id, ...withOdds(c.advance, advance, evidence), due_at: new Date(Date.parse(o.created_at) + 12 * HOUR).toISOString(), dedupe_key: `advance_due:${o.id}` };
  });
};

/** An order is due tomorrow or sooner and isn't ready. */
export const orderDue: Rule = (s) => {
  const tomorrow = addDays(indiaDay(s.now), 1);
  return s.orders.filter((o) => o.due_on && o.due_on <= tomorrow && ["confirmed", "advance_paid", "in_production"].includes(o.status)).map((o) => ({
    kind: "order_due" as const, lead_id: o.lead_id, quote_id: o.quote_id, order_id: o.id, ...flat(o.total - o.paid),
    evidence: { note: `${ORDER_LABEL[o.status]}, ${money(o.paid)} of ${money(o.total)} paid`, at: null, href: `/orders` },
    due_at: indiaTime(new Date(`${o.due_on}T06:30:00Z`), -1, 17).toISOString(), dedupe_key: `order_due:${o.id}:${o.due_on}`,
  }));
};

/** Two to seven days after delivery, while it is fresh, ask once for a review. */
export const reviewAsk: Rule = (s) => {
  const today = indiaDay(s.now);
  return s.orders.filter((o) => o.status === "delivered" && o.delivered_on && !s.reviewed.has(o.id) && addDays(o.delivered_on, 2) <= today && addDays(o.delivered_on, 7) >= today).map((o) => ({
    kind: "review_ask" as const, lead_id: o.lead_id, quote_id: o.quote_id, order_id: o.id, ...flat(null),
    evidence: { note: `Delivered ${day(o.delivered_on!)}`, at: null, href: `/leads/${o.lead_id}#after-sale` },
    due_at: indiaTime(new Date(`${addDays(o.delivered_on!, 2)}T06:30:00Z`), 0, 11).toISOString(), dedupe_key: `review_ask:${o.id}`,
  }));
};

/** Reorder and occasion reminders are marketing: only for customers who agreed, and never after an opt-out. */
const mayRemind = (l: ScoredLead) => !reminderBlock(l, l.opted_out);

/** A repeat buyer is past 1.5 times their usual gap between orders, with nothing open. */
export const reorder: Rule = (s, c) => {
  const leads = new Map(s.leads.map((l) => [l.id, l]));
  const busy = new Set([...s.quotes.filter((q) => ["draft", "sent", "viewed"].includes(q.status)).map((q) => q.lead_id), ...s.orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).map((o) => o.lead_id)]);
  return [...customerStats(s.orders).values()].flatMap((st) => {
    const lead = leads.get(st.lead_id);
    if (!lead || !mayRemind(lead) || busy.has(lead.id) || !isOverdue(st, s.now)) return [];
    const usual = Math.round(st.medianGap!);
    const evidence: Evidence = { note: `Last order`, at: st.last, after: `, usually every ${usual} ${usual === 1 ? "day" : "days"}`, href: `/leads/${lead.id}#after-sale` };
    return [{ kind: "reorder", lead_id: lead.id, quote_id: null, order_id: st.lastOrder, ...withOdds(c.repeat, Math.round(st.spend / st.orders), evidence), due_at: new Date(Date.parse(st.last) + 1.5 * st.medianGap! * DAY_MS).toISOString(), dedupe_key: `reorder:${lead.id}:${st.lastOrder}` }];
  });
};

/** A customer's birthday or anniversary is three weeks away or less. */
export const occasion: Rule = (s, c) => {
  const today = indiaDay(s.now);
  const leads = new Map(s.leads.map((l) => [l.id, l]));
  const spend = customerStats(s.orders);
  return s.occasions.flatMap((o) => {
    const lead = o.lead_id ? leads.get(o.lead_id) : undefined;
    const next = nextOn(o, today);
    if (!lead || !next || !mayRemind(lead)) return [];
    const days = daysUntil(next, today);
    if (days < 1 || days > OCCASION_LEAD_DAYS) return [];
    const st = spend.get(lead.id);
    const evidence: Evidence = { note: `${o.name[0].toUpperCase()}${o.name.slice(1)} on ${day(next)}`, at: null, href: `/leads/${lead.id}#after-sale` };
    return [{ kind: "occasion", lead_id: lead.id, quote_id: null, order_id: null, ...withOdds(c.repeat, st ? Math.round(st.spend / st.orders) : lead.est_value || c.typicalOrder, evidence), due_at: `${addDays(next, -OCCASION_LEAD_DAYS)}T03:30:00.000Z`, dedupe_key: `occasion:${o.id}:${next}` }];
  });
};

/** A lead asked something only the owner can answer. */
export const openQuestion: Rule = (s, c) => {
  const leads = new Map(s.leads.map((l) => [l.id, l]));
  const seen = new Set<string>();
  return s.questions.flatMap((q) => {
    const lead = leads.get(q.lead_id);
    if (!lead || !open(lead) || seen.has(lead.id)) return [];
    seen.add(lead.id);
    const evidence: Evidence = { note: "Asked", at: q.asked_at, href: `/leads/${lead.id}#from-chat`, words: q.question };
    return [{ kind: "open_question", lead_id: lead.id, quote_id: null, order_id: null, ...withOdds(c.enquiry(lead, s.now), lead.est_value || c.typicalOrder, evidence), due_at: q.asked_at, dedupe_key: `open_question:${lead.id}:${q.asked_at}` }];
  });
};

/** An open lead had no contact for three days and has nothing planned. */
export const goneQuiet: Rule = (s, c) => quietLeads(s.leads, s.sequences, s.now).map((l) => {
  const since = l.last_contacted_at ?? l.created_at;
  const evidence: Evidence = { note: l.last_contacted_at ? "Last contact" : "Added", at: since, href: `/leads/${l.id}#followups` };
  return { kind: "gone_quiet", lead_id: l.id, quote_id: null, order_id: null, ...withOdds(c.enquiry(l, s.now), l.est_value || c.typicalOrder, evidence), due_at: new Date(Date.parse(since) + 3 * DAY_MS).toISOString(), dedupe_key: `gone_quiet:${l.id}:${since}` };
});

/** When one lead has several, the first kind in this list is the one shown. */
export const RULES: [ActionKind, Rule][] = [
  ["advance_due", advanceDue], ["order_due", orderDue], ["quote_expiring", quoteExpiring], ["quote_unanswered", quoteUnanswered],
  ["new_enquiry", newEnquiry], ["open_question", openQuestion], ["review_ask", reviewAsk], ["occasion", occasion], ["reorder", reorder], ["gone_quiet", goneQuiet],
];

/** Every action the rows call for now, at most one per lead. */
export function proposeActions(state: ActionState): ActionDraft[] {
  const chance = chances(state);
  const taken = new Set<string>();
  return RULES.flatMap(([, rule]) => rule(state, chance)).filter((d) => !taken.has(d.lead_id) && Boolean(taken.add(d.lead_id)));
}

/** Reads what the rules need. */
export async function actionState(db: Db, now: Date): Promise<ActionState> {
  const [leads, quotes, orders, events, sequences, conversations, messages, activities, questions, occasions, reviews] = await Promise.all([
    listLeads(db, now), db.list("quotes"), db.list("orders"), db.list("order_events", { order: { by: "at" } }), db.list("sequences"),
    db.list("conversations"), db.list("messages", { in: { direction: ["in", "out"] }, order: { by: "sent_at" } }),
    db.list("lead_activities", { in: { type: ["message_sent", "status_changed"] }, order: { by: "occurred_at" } }),
    db.list("open_question_log", { order: { by: "asked_at", ascending: false } }), db.list("occasions"), db.list("review_requests"),
  ]);
  const leadOf = new Map(conversations.map((c) => [c.id, c.lead_id]));
  const lastIn = new Map<string, string>(), lastOut = new Map<string, string>(), firstIn = new Map<string, { at: string; words: string; id: string }>();
  const later = (map: Map<string, string>, key: string, at: string) => { if ((map.get(key) ?? "") < at) map.set(key, at); };
  for (const m of messages) {
    const lead = leadOf.get(m.conversation_id);
    if (!lead || m.sent_at > now.toISOString()) continue;
    if (m.direction === "in") { later(lastIn, lead, m.sent_at); if (!firstIn.has(lead)) firstIn.set(lead, { at: m.sent_at, words: m.body, id: m.id }); }
    else later(lastOut, lead, m.sent_at);
  }
  const closedAt = new Map<string, string>();
  for (const a of activities as LeadActivity[]) {
    if (a.occurred_at > now.toISOString()) continue;
    if (a.type === "message_sent") later(lastOut, a.lead_id, a.occurred_at);
    else if (a.detail.to === "won" || a.detail.to === "lost") closedAt.set(a.lead_id, a.occurred_at);
  }
  return {
    now, leads, quotes, orders, events: events.filter((e) => e.at <= now.toISOString()), sequences, lastIn, lastOut, firstIn, closedAt,
    occasions: occasions.filter((o) => o.lead_id), reviewed: new Set(reviews.map((r) => r.order_id)),
    questions: questions.filter((q) => !q.answered_fact_id && q.asked_at <= now.toISOString()),
  };
}

/** The database hands JSON back with its keys in its own order, so compare without regard to order. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
const sameJson = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/**
 * Brings the stored list in line with the rows: adds what is new, updates the
 * numbers on open ones, and expires those whose reason has gone.
 */
export async function refreshActions(db: Db, now = new Date()) {
  const drafts = proposeActions(await actionState(db, now));
  const stored = await db.list("actions");
  const byKey = new Map(stored.map((a) => [a.dedupe_key, a]));
  const wanted = new Set(drafts.map((d) => d.dedupe_key));
  let added = 0, expired = 0;
  for (const d of drafts) {
    const had = byKey.get(d.dedupe_key);
    if (!had) {
      try {
        await db.insert("actions", [{ ...d, status: "open" }]);
        added++;
      } catch (error) {
        // Another refresh got there first. Anything else is a real failure.
        if (!(await db.list("actions", { eq: { dedupe_key: d.dedupe_key } })).length) throw error;
      }
    } else if (had.status === "open" || had.status === "snoozed" || had.status === "expired") {
      const changed = had.expected_inr !== d.expected_inr || had.probability !== d.probability || !sameJson(had.evidence, d.evidence) || had.status === "expired";
      if (changed) await db.update("actions", had.id, { expected_inr: d.expected_inr, probability: d.probability, prob_low: d.prob_low, prob_high: d.prob_high, evidence: d.evidence, ...(had.status === "expired" && { status: "open" }) });
    }
  }
  for (const a of stored) {
    if ((a.status === "open" || a.status === "snoozed") && !wanted.has(a.dedupe_key)) {
      await db.update("actions", a.id, { status: "expired" });
      expired++;
    }
  }
  return { added, expired };
}

export const actionUpdate = z.discriminatedUnion("action", [
  z.object({ action: z.literal("done") }),
  z.object({ action: z.literal("snooze"), days: z.union([z.literal(1), z.literal(3), z.literal(7)]) }),
  z.object({ action: z.literal("reopen") }),
]);

/** Done, snoozed until a morning, or back on the list. */
export async function updateAction(db: Db, id: string, change: z.infer<typeof actionUpdate>, now = new Date()) {
  const action = await db.get("actions", id);
  if (!action) return null;
  if (change.action === "done") return db.update("actions", id, { status: "done", done_at: now.toISOString(), snoozed_until: null });
  if (change.action === "snooze") return db.update("actions", id, { status: "snoozed", snoozed_until: indiaTime(now, change.days, 9).toISOString() });
  return db.update("actions", id, { status: "open", done_at: null, snoozed_until: null });
}

/** One card, joined with its lead, quote and order. */
export async function todayCard(db: Db, business: Business, id: string): Promise<TodayCard | null> {
  const action = await db.get("actions", id);
  const lead = action && await db.get("leads", action.lead_id);
  if (!action || !lead) return null;
  return {
    ...action, lead: { id: lead.id, name: lead.name, phone: lead.phone, language: lead.language ?? business.language, status: lead.status, is_demo: lead.is_demo },
    quote: action.quote_id ? await db.get("quotes", action.quote_id) : null, order: action.order_id ? await db.get("orders", action.order_id) : null,
  };
}

/** What the timeline says when a card's message was opened in WhatsApp. */
const SENT_NOTE: Partial<Record<ActionKind, string>> = {
  new_enquiry: "Sent a first reply from Today", quote_unanswered: "Sent a reminder about the quote", quote_expiring: "Sent a reminder that the quote runs out",
  advance_due: "Asked for the advance", review_ask: "Asked for a review", reorder: "Asked about a new order", occasion: "Wrote ahead of their occasion",
};

/**
 * The owner opened the card's message in WhatsApp. Like the follow-ups, that counts as sent:
 * it goes on the timeline and the card is done.
 */
export async function sendAction(db: Db, business: Business, id: string, origin: string, now = new Date()) {
  const card = await todayCard(db, business, id);
  if (!card) return null;
  const extras: Parameters<typeof cardMessage>[3] = {};
  if (card.kind === "review_ask" && business.public_slug) extras.referral = referralLink(business, await referralCode(db, card.lead_id), origin);
  if (card.kind === "occasion") {
    const [, id, on] = card.dedupe_key.split(":");
    const o = await db.get("occasions", id);
    extras.occasion = o && { name: o.name, on };
  }
  const message = cardMessage(card, business, origin, extras);
  if (!message) throw new Refused("This card has no message of its own. Open the lead to write one.");
  if (card.status !== "done") {
    if (card.kind === "review_ask" && card.order_id) await askReview(db, { id: card.order_id, lead_id: card.lead_id }, now);
    await db.insert("lead_activities", [{ lead_id: card.lead_id, type: "message_sent", channel: "whatsapp", body: SENT_NOTE[card.kind] ?? "Sent a message from Today", detail: { action_id: id }, occurred_at: now.toISOString() }]);
    await db.update("leads", card.lead_id, { last_contacted_at: now.toISOString() });
    await updateAction(db, id, { action: "done" }, now);
  }
  return message;
}

/** Days before an order in which a done action counts toward it. */
export const RECOVERY_DAYS = 14;

/**
 * Rupees recovered: orders that came within 14 days after an action for the same
 * lead was marked done. A plain count, not proof that the action caused the order.
 */
export function recovered(actions: Action[], orders: Order[], since?: string) {
  const done = actions.filter((a) => a.status === "done" && a.done_at);
  const counted = orders.filter((o) => o.status !== "cancelled" && (!since || o.created_at >= since) && done.some((a) =>
    a.lead_id === o.lead_id && a.done_at! <= o.created_at && Date.parse(o.created_at) - Date.parse(a.done_at!) <= RECOVERY_DAYS * DAY_MS));
  return { orders: counted.length, rupees: counted.reduce((t, o) => t + o.total, 0) };
}

/** How many cards Today shows before "show all". */
export const TODAY_CARDS = 7;

export type TodayCard = Action & { lead: Pick<ScoredLead, "id" | "name" | "phone" | "status" | "is_demo"> & { language: Language }; quote: Quote | null; order: Order | null };

/** Kinds of card, in the order Today takes turns between them. */
export const GROUPS: { name: string; kinds: ActionKind[] }[] = [
  { name: "Customers waiting", kinds: ["new_enquiry", "open_question"] },
  { name: "Money due", kinds: ["advance_due", "order_due"] },
  { name: "Quotes", kinds: ["quote_expiring", "quote_unanswered"] },
  { name: "After the sale", kinds: ["review_ask", "reorder", "occasion"] },
  { name: "Gone quiet", kinds: ["gone_quiet"] },
];
export const groupOf = (kind: ActionKind) => GROUPS.findIndex((g) => g.kinds.includes(kind));
const byRupees = <T extends Pick<Action, "expected_inr" | "due_at">>(x: T, y: T) => (y.expected_inr ?? -1) - (x.expected_inr ?? -1) || x.due_at.localeCompare(y.due_at);

/**
 * Today's top cards: the best of each group in turn, most rupees first within a group,
 * so fifteen waiting enquiries don't hide an advance that is due. The rest follow.
 * A new enquiry still inside its first hour goes first in its group: how fast the first reply
 * comes is what the leak report's reply-speed numbers measure.
 */
export function pickToday<T extends Pick<Action, "kind" | "expected_inr" | "due_at">>(cards: T[], size = TODAY_CARDS, now = new Date()) {
  const fresh = (c: T) => Number(c.kind === "new_enquiry" && c.due_at > now.toISOString());
  const queues = GROUPS.map((_, i) => cards.filter((c) => groupOf(c.kind) === i).toSorted((x, y) => fresh(y) - fresh(x) || byRupees(x, y)));
  const top: T[] = [];
  while (top.length < size && queues.some((q) => q.length)) for (const q of queues) if (q.length && top.length < size) top.push(q.shift()!);
  return { top, rest: queues.flat() };
}

/** The open list in Today's order. Snoozed ones come back on their morning. */
export async function todayList(db: Db, business: Business, now = new Date()) {
  await refreshActions(db, now);
  const [actions, leads, quotes, orders] = await Promise.all([db.list("actions"), db.list("leads"), db.list("quotes"), db.list("orders")]);
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const shown = actions.filter((a) => a.status === "open" || (a.status === "snoozed" && a.snoozed_until! <= now.toISOString()));
  const cards = shown.flatMap((a): TodayCard[] => {
    const lead = leadById.get(a.lead_id);
    return lead ? [{ ...a, lead: { id: lead.id, name: lead.name, phone: lead.phone, language: lead.language ?? business.language, status: lead.status, is_demo: lead.is_demo }, quote: quotes.find((q) => q.id === a.quote_id) ?? null, order: orders.find((o) => o.id === a.order_id) ?? null }] : [];
  });
  const { top, rest } = pickToday(cards, TODAY_CARDS, now);
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  return {
    top, rest,
    doneToday: actions.filter((a) => a.status === "done" && a.done_at! >= indiaTime(now, 0, 0).toISOString()).length,
    snoozed: actions.filter((a) => a.status === "snoozed" && a.snoozed_until! > now.toISOString()).length,
    recovered: { all: recovered(actions, orders), week: recovered(actions, orders, weekAgo) },
  };
}
