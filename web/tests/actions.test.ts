import { beforeEach, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Order, Quote } from "@/lib/data/types";
import { advanceDue, chances, goneQuiet, newEnquiry, openQuestion, orderDue, proposeActions, quoteExpiring, quoteUnanswered, pickToday, recovered, refreshActions, reviewAsk, groupOf, TODAY_CARDS, todayList, updateAction, type ActionState } from "@/lib/services/actions";
import { acceptQuote, createQuote, quoteSchema, sendQuote } from "@/lib/services/quotes";
import type { ScoredLead } from "@/lib/services/leads";

// Monday 14 December 2026, noon in India.
const now = new Date("2026-12-14T06:30:00Z");
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();

const lead = (id: string, extra: Partial<ScoredLead> = {}): ScoredLead => ({
  id, business_id: "b", created_at: ago(24 * 20), campaign_id: null, name: `Lead ${id}`, email: null, phone: "+919800000000", instagram: null, source: "whatsapp", origin: "form",
  status: "qualified", interest: "Custom A2 poster", est_value: 2000, buyer_type: null, language: null, visits: null, time_on_site: null, pages_per_visit: null, do_not_email: false,
  last_contacted_at: ago(24), converted_at: null, is_demo: true, public_fit: 50, fit: 50, engagement: 20, priority: 40, band: "warm", opted_out: false, quote: null, ...extra,
});
const quote = (id: string, lead_id: string, extra: Partial<Quote> = {}): Quote => ({
  id, business_id: "b", created_at: ago(72), lead_id, token: "x".repeat(22), status: "sent", subtotal: 3000, discount: 0, total: 3000, advance_pct: 50, valid_until: "2026-12-20",
  needed_by: null, notes: "", created_from_extraction: null, payment_link_id: null, payment_link_url: null, sent_at: ago(72), viewed_at: null, decided_at: null, ...extra,
});
const order = (id: string, lead_id: string, extra: Partial<Order> = {}): Order => ({
  id, business_id: "b", created_at: ago(24), lead_id, quote_id: null, status: "confirmed", total: 4000, paid: 0, due_on: "2026-12-20", delivered_on: null, updated_at: ago(24), ...extra,
});
const state = (extra: Partial<ActionState>): ActionState => ({
  now, leads: [], quotes: [], orders: [], events: [], sequences: [], lastIn: new Map(), lastOut: new Map(), firstIn: new Map(), questions: [], closedAt: new Map(), occasions: [], reviewed: new Set(), ...extra,
});
const run = (s: ActionState, rule: (s: ActionState, c: ReturnType<typeof chances>) => unknown[]) => rule(s, chances(s));

describe("each rule, with a fixed clock", () => {
  it("new enquiry: someone wrote and got no answer", () => {
    const s = state({ leads: [lead("a", { status: "new", created_at: ago(3), last_contacted_at: null }), lead("b", { status: "new", created_at: ago(3), last_contacted_at: ago(1) })],
      firstIn: new Map([["a", { at: ago(3), words: "Do you print A1?", id: "m1" }]]) });
    const [card, ...rest] = run(s, newEnquiry) as ReturnType<typeof newEnquiry>;
    expect(rest).toEqual([]);
    expect(card).toMatchObject({ kind: "new_enquiry", lead_id: "a", evidence: { href: "/leads/a#message-m1", words: "Do you print A1?" }, dedupe_key: "new_enquiry:a" });
    // No history: the starting estimate of 20% of the lead's ₹2,000.
    expect(card).toMatchObject({ probability: 0.2, expected_inr: 400 });
  });

  it("quote unanswered: 48 hours after sending, unless they replied or were nudged since", () => {
    const leads = [lead("a"), lead("b"), lead("c"), lead("d")];
    const quotes = [quote("q1", "a"), quote("q2", "b"), quote("q3", "c"), quote("q4", "d", { sent_at: ago(30) })];
    const s = state({ leads, quotes, lastIn: new Map([["b", ago(10)]]), lastOut: new Map([["c", ago(20)]]) });
    const cards = run(s, quoteUnanswered) as ReturnType<typeof quoteUnanswered>;
    expect(cards.map((c) => c.lead_id)).toEqual(["a"]);
    expect(cards[0]).toMatchObject({ quote_id: "q1", evidence: { note: "₹3,000 quote sent", after: ", not opened yet", href: "/leads/a#quotes" }, expected_inr: 1200 });
  });

  it("quote expiring: valid for two days or less, and it replaces the unanswered card", () => {
    const s = state({ leads: [lead("a"), lead("b")], quotes: [quote("q1", "a", { valid_until: "2026-12-16" }), quote("q2", "b", { valid_until: "2026-12-13", status: "sent" })] });
    expect((run(s, quoteExpiring) as ReturnType<typeof quoteExpiring>).map((c) => c.quote_id)).toEqual(["q1"]);
    expect(run(s, quoteUnanswered)).toEqual([]);
  });

  it("advance due: confirmed for 12 hours with nothing paid", () => {
    const s = state({ leads: [lead("a"), lead("b"), lead("c")], quotes: [quote("q1", "a", { advance_pct: 30, total: 4000 })],
      orders: [order("o1", "a", { quote_id: "q1" }), order("o2", "b", { paid: 500, status: "advance_paid" }), order("o3", "c", { created_at: ago(2) })] });
    const cards = run(s, advanceDue) as ReturnType<typeof advanceDue>;
    expect(cards.map((c) => c.order_id)).toEqual(["o1"]);
    // 30% of ₹4,000 is ₹1,200; the starting estimate says 85% of advances come in.
    expect(cards[0]).toMatchObject({ probability: 0.85, expected_inr: 1020 });
  });

  it("order due: tomorrow or sooner and not ready", () => {
    const s = state({ orders: [order("o1", "a", { due_on: "2026-12-15", paid: 2000, status: "in_production" }), order("o2", "b", { due_on: "2026-12-16" }), order("o3", "c", { due_on: "2026-12-14", status: "ready" })] });
    const cards = run(s, orderDue) as ReturnType<typeof orderDue>;
    expect(cards.map((c) => c.order_id)).toEqual(["o1"]);
    expect(cards[0]).toMatchObject({ expected_inr: 2000, probability: null, evidence: { note: "Printing, ₹2,000 of ₹4,000 paid" } });
  });

  it("review ask: two to seven days after delivery, once per order", () => {
    const s = state({ orders: [order("o1", "a", { status: "delivered", delivered_on: "2026-12-12", paid: 4000 }), order("o2", "b", { status: "delivered", delivered_on: "2026-12-13", paid: 4000 }), order("o3", "c", { status: "delivered", delivered_on: "2026-12-05", paid: 4000 })] });
    const cards = run(s, reviewAsk) as ReturnType<typeof reviewAsk>;
    expect(cards.map((c) => c.dedupe_key)).toEqual(["review_ask:o1"]);
    expect(cards[0].expected_inr).toBeNull();
  });

  it("open question: shows the newest question a lead is waiting on", () => {
    const s = state({ leads: [lead("a")], questions: [{ lead_id: "a", question: "Do you deliver to Pune?", asked_at: ago(5) }, { lead_id: "a", question: "Glossy?", asked_at: ago(50) }] });
    const cards = run(s, openQuestion) as ReturnType<typeof openQuestion>;
    expect(cards).toHaveLength(1);
    expect(cards[0].evidence).toMatchObject({ words: "Do you deliver to Pune?", href: "/leads/a#from-chat" });
  });

  it("gone quiet: three days without contact and nothing planned", () => {
    const s = state({ leads: [lead("a", { last_contacted_at: ago(24 * 4) }), lead("b", { last_contacted_at: ago(24 * 4) }), lead("c", { last_contacted_at: ago(24) })],
      sequences: [{ id: "s", business_id: "b", created_at: ago(5), lead_id: "b", campaign_id: null, goal: "", status: "active", open_questions: [] } as never] });
    expect((run(s, goneQuiet) as ReturnType<typeof goneQuiet>).map((c) => c.lead_id)).toEqual(["a"]);
  });

  it("keeps one card per lead, the one that matters most", () => {
    const s = state({ leads: [lead("a", { last_contacted_at: ago(24 * 5) })], quotes: [quote("q1", "a", { sent_at: ago(24 * 5), valid_until: "2026-12-15" })] });
    expect(proposeActions(s).map((d) => d.kind)).toEqual(["quote_expiring"]);
  });
});

describe("chances from the shop's own history", () => {
  it("counts quotes that were still open at the same age", () => {
    const leads = [lead("a")];
    // Ten old quotes, decided a day after sending: 6 accepted. With the 0.4 prior worth 10: (6 + 4) / 20.
    const quotes = Array.from({ length: 10 }, (_, i) => quote(`q${i}`, "a", { sent_at: ago(24 * 30), decided_at: ago(24 * 29), status: i < 6 ? "accepted" : "declined" }));
    const c = chances(state({ leads, quotes }));
    expect(c.quote(quote("new", "a", { sent_at: ago(10) }), leads[0], now)).toMatchObject({ mean: 0.5, n: 10, successes: 6, starting: true });
    // None of them was still open after 3 days, so an older quote falls back to the starting estimate.
    expect(c.quote(quote("old", "a", { sent_at: ago(24 * 4) }), leads[0], now)).toMatchObject({ mean: 0.4, n: 0 });
  });
});

describe("the stored list", () => {
  let db: Db, business: Business;
  beforeEach(async () => {
    const store = demoBusinessStore(createDemoStore(now));
    business = (await store.find())!;
    db = store.db(business.id);
  });

  it("never makes the same action twice", async () => {
    const first = await refreshActions(db, now);
    expect(first.added).toBeGreaterThan(2);
    expect(await refreshActions(db, now)).toEqual({ added: 0, expired: 0 });
    const keys = (await db.list("actions")).map((a) => a.dedupe_key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  // The database returns JSON with its keys reordered. That alone must not rewrite every card on each visit.
  it("leaves a card alone when only the order of its evidence's keys changed", async () => {
    await refreshActions(db, now);
    for (const a of await db.list("actions")) await db.update("actions", a.id, { evidence: Object.fromEntries(Object.entries(a.evidence).reverse()) as typeof a.evidence });
    const writes: string[] = [];
    const watched: Db = { ...db, update: (table, id, change) => (writes.push(id), db.update(table, id, change)) };
    await refreshActions(watched, now);
    expect(writes).toEqual([]);
  });

  it("expires an action when its reason goes, and done ones stay done", async () => {
    const [lead] = (await db.list("leads", { eq: { status: "qualified" } })).filter((l) => l.phone);
    const made = await createQuote(db, business, lead.id, quoteSchema.parse({ items: [{ product_id: business.products[0].id, description: business.products[0].name, qty: 2, unit_price: business.products[0].price }] }), new Date(now.getTime() - 3 * 86_400_000));
    await sendQuote(db, business, made!.id, "https://example.test", new Date(now.getTime() - 3 * 86_400_000));
    await refreshActions(db, now);
    const [nudge] = await db.list("actions", { eq: { quote_id: made!.id } });
    expect(nudge).toMatchObject({ kind: "quote_unanswered", status: "open" });

    await acceptQuote(db, (await db.get("quotes", made!.id))!, "customer", now);
    await refreshActions(db, now);
    expect((await db.get("actions", nudge.id))!.status).toBe("expired");

    const [other] = await db.list("actions", { eq: { status: "open" } });
    await updateAction(db, other.id, { action: "done" }, now);
    await refreshActions(db, new Date(now.getTime() + 3_600_000));
    expect((await db.get("actions", other.id))!.status).toBe("done");
  });

  it("brings a snoozed card back on its morning", async () => {
    const ids = (l: Awaited<ReturnType<typeof todayList>>) => [...l.top, ...l.rest].map((c) => c.id);
    const card = (await todayList(db, business, now)).top[0];
    await updateAction(db, card.id, { action: "snooze", days: 1 }, now);
    expect(ids(await todayList(db, business, now))).not.toContain(card.id);
    // 9:00 in India the next day.
    const morning = new Date("2026-12-15T03:31:00Z");
    expect(ids(await todayList(db, business, morning))).toContain(card.id);
  });

  it("shows a believable list for the demo, taking turns between kinds", async () => {
    const { top, rest } = await todayList(db, business, now);
    expect(top).toHaveLength(TODAY_CARDS);
    expect(new Set(top.map((c) => groupOf(c.kind))).size).toBeGreaterThanOrEqual(4);
    for (const c of [...top, ...rest]) expect(c.evidence.href).toMatch(/^\/(leads\/[0-9a-f-]{36}(#[\w-]+)?|orders)$/);
  });
});

describe("picking the top cards", () => {
  it("takes turns between groups, most rupees first in each", () => {
    const c = (kind: string, expected_inr: number | null) => ({ kind, expected_inr, due_at: now.toISOString() }) as never;
    const cards = [c("new_enquiry", 900), c("new_enquiry", 800), c("new_enquiry", 700), c("gone_quiet", 5000), c("advance_due", 100), c("review_ask", null)];
    const { top, rest } = pickToday(cards, 5);
    expect(top.map((x: { kind: string; expected_inr: number | null }) => `${x.kind} ${x.expected_inr}`)).toEqual(["new_enquiry 900", "advance_due 100", "review_ask null", "gone_quiet 5000", "new_enquiry 800"]);
    expect(rest).toHaveLength(1);
  });

  it("put an enquiry still inside its first hour ahead of bigger ones", () => {
    const card = (expected_inr: number, minutesLeft: number) => ({ kind: "new_enquiry" as const, expected_inr, due_at: new Date(now.getTime() + minutesLeft * 60_000).toISOString() });
    const { top, rest } = pickToday([card(5000, -30), card(200, 50), card(900, 10)], 1, now);
    expect([top, rest]).toEqual([[card(900, 10)], [card(200, 50), card(5000, -30)]]);
  });
});

describe("rupees recovered", () => {
  it("counts an order that came within 14 days after a done action for that lead", () => {
    const done = (lead_id: string, at: string) => ({ id: lead_id, business_id: "b", created_at: at, kind: "gone_quiet", lead_id, quote_id: null, order_id: null, expected_inr: 1, probability: null, prob_low: null, prob_high: null, evidence: { note: "", at: null, href: "" }, due_at: at, status: "done", snoozed_until: null, done_at: at, dedupe_key: lead_id }) as const;
    const orders = [order("o1", "a", { created_at: ago(24 * 2), total: 5000 }), order("o2", "b", { created_at: ago(24 * 2), total: 7000 }), order("o3", "c", { created_at: ago(24 * 2), total: 9000 })];
    // a: done 5 days before its order. b: done 20 days before. c: done after its order.
    const actions = [done("a", ago(24 * 7)), done("b", ago(24 * 22)), done("c", ago(24))];
    expect(recovered([...actions], orders)).toEqual({ orders: 1, rupees: 5000 });
  });
});

describe("this week", () => {
  it("shows rates only with enough cases, and counts that add up to rows", async () => {
    const { weekView, MIN_RATE_N } = await import("@/lib/services/week");
    const store = demoBusinessStore(createDemoStore(now));
    const business = (await store.find())!;
    const db = store.db(business.id);
    const week = await weekView(db, now);
    for (const r of week.rates) {
      if (r.now.n < MIN_RATE_N) expect(r.now.rate).toBeNull();
      else {
        expect(r.now.rate).toBeCloseTo(r.now.successes / r.now.n, 12);
        expect(r.now.low!).toBeLessThanOrEqual(r.now.rate!);
        expect(r.now.high!).toBeGreaterThanOrEqual(r.now.rate!);
      }
    }
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    expect(week.counts[0].now).toBe((await db.list("leads")).filter((l) => l.created_at >= weekAgo && l.created_at < now.toISOString()).length);
    expect(week.atRiskTotal).toBe(week.atRisk.reduce((s, q) => s + q.total, 0));
  });
});
