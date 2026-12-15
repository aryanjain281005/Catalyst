import { beforeEach, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Occasion, Order } from "@/lib/data/types";
import { chances, occasion, refreshActions, reorder, reviewAsk, sendAction, todayList, type ActionState } from "@/lib/services/actions";
import { addOccasion, askReview, customerGroups, customerStats, groupFor, groupSummary, markReviewed, nextOn, referralCode, referralStats, removeOccasion, recursYearly, type CustomerStats } from "@/lib/services/after-sale";
import type { ScoredLead } from "@/lib/services/leads";

// Monday 14 December 2026, noon in India.
const now = new Date("2026-12-14T06:30:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

const lead = (id: string, extra: Partial<ScoredLead> = {}): ScoredLead => ({
  id, business_id: "b", created_at: daysAgo(60), campaign_id: null, name: `Lead ${id}`, email: null, phone: "+919800000000", instagram: null, source: "whatsapp", origin: "form",
  status: "won", interest: "Custom A2 poster", est_value: 2000, buyer_type: null, language: null, visits: null, time_on_site: null, pages_per_visit: null, do_not_email: false,
  last_contacted_at: daysAgo(10), converted_at: null, is_demo: true, marketing_ok: true, referred_by: null, public_fit: 50, fit: 50, engagement: 20, priority: 40, band: "warm", opted_out: false, quote: null, ...extra,
});
const order = (id: string, lead_id: string, age: number, extra: Partial<Order> = {}): Order => ({
  id, business_id: "b", created_at: daysAgo(age), lead_id, quote_id: null, status: "delivered", total: 1000, paid: 1000, due_on: null, delivered_on: daysAgo(age - 2).slice(0, 10), updated_at: daysAgo(age), ...extra,
});
const occ = (id: string, lead_id: string, date: string, extra: Partial<Occasion> = {}): Occasion => ({
  id, business_id: "b", created_at: daysAgo(30), lead_id, name: "Daughter's birthday", date, recurring: true, source: "owner", created_from_extraction: null, ...extra,
});
const state = (extra: Partial<ActionState>): ActionState => ({
  now, leads: [], quotes: [], orders: [], events: [], sequences: [], lastIn: new Map(), lastOut: new Map(), firstIn: new Map(), questions: [], closedAt: new Map(), occasions: [], reviewed: new Set(), ...extra,
});
const run = (s: ActionState, rule: typeof reorder) => rule(s, chances(s));
const stats = (orders: number, lastAge: number, spend: number, medianGap: number | null = null): CustomerStats => ({
  lead_id: "x", orders, spend, first: daysAgo(lastAge + (medianGap ?? 0) * (orders - 1)), last: daysAgo(lastAge), lastOrder: "o", medianGap,
});

describe("customer groups", () => {
  it("adds up each customer's orders, leaving out cancelled ones, with the middle gap between them", () => {
    const s = customerStats([order("1", "a", 30), order("2", "a", 20), order("3", "a", 4), order("4", "a", 1, { status: "cancelled" }), order("5", "b", 3, { total: 500 })]);
    expect(s.get("a")).toMatchObject({ orders: 3, spend: 3000, medianGap: 10, last: daysAgo(4), lastOrder: "3" });
    expect(s.get("b")).toMatchObject({ orders: 1, spend: 500, medianGap: null });
  });

  it("puts one-order customers in Promising, One-time or Lost by how long ago, at the day boundaries", () => {
    expect(groupFor(stats(1, 14, 1000), now, 1000)).toBe("promising");
    expect(groupFor(stats(1, 14.01, 1000), now, 1000)).toBe("one_time");
    expect(groupFor(stats(1, 45, 1000), now, 1000)).toBe("one_time");
    expect(groupFor(stats(1, 45.01, 1000), now, 1000)).toBe("lost");
  });

  it("makes a recent repeat buyer a Champion only when they spend well, and Loyal otherwise", () => {
    // Two orders need twice the middle spend; three orders need the middle.
    expect(groupFor(stats(2, 3, 2000, 10), now, 1000)).toBe("champions");
    expect(groupFor(stats(2, 3, 1999, 10), now, 1000)).toBe("loyal");
    expect(groupFor(stats(3, 3, 1000, 10), now, 1000)).toBe("champions");
    expect(groupFor(stats(3, 3, 999, 10), now, 1000)).toBe("loyal");
    expect(groupFor(stats(2, 20, 5000, 20), now, 1000)).toBe("loyal");
  });

  it("calls a repeat buyer At risk past 1.5 times their usual gap, or 45 days since the last order", () => {
    expect(groupFor(stats(2, 15, 5000, 10), now, 1000)).toBe("loyal");
    expect(groupFor(stats(2, 15.01, 5000, 10), now, 1000)).toBe("at_risk");
    expect(groupFor(stats(2, 46, 5000, 60), now, 1000)).toBe("at_risk");
  });

  it("fills Champions and At risk in the demo, and counts who can get reminders", async () => {
    const store = demoBusinessStore(createDemoStore(now));
    const db = store.db((await store.find())!.id);
    const groups = await groupSummary(db, now);
    const count = (g: string) => groups.find((x) => x.group === g)!;
    expect(count("champions").count).toBeGreaterThan(0);
    expect(count("at_risk").count).toBeGreaterThan(0);
    for (const g of groups) expect(g.reachable).toBeLessThanOrEqual(g.count);
    const orders = await db.list("orders");
    expect(groups.reduce((t, g) => t + g.count, 0)).toBe(customerGroups(orders, now).size);
    expect(groups.reduce((t, g) => t + g.spend, 0)).toBe(orders.filter((o) => o.status !== "cancelled").reduce((t, o) => t + o.total, 0));
  });
});

describe("dates to remember", () => {
  it("finds the next day a yearly date falls on, and drops a one-off once it has passed", () => {
    expect(nextOn({ date: "2019-12-20", recurring: true }, "2026-12-14")).toBe("2026-12-20");
    expect(nextOn({ date: "2019-12-14", recurring: true }, "2026-12-14")).toBe("2026-12-14");
    expect(nextOn({ date: "2019-03-01", recurring: true }, "2026-12-14")).toBe("2027-03-01");
    expect(nextOn({ date: "2020-02-29", recurring: true }, "2026-12-14")).toBe("2027-02-28");
    expect(nextOn({ date: "2020-02-29", recurring: true }, "2027-03-01")).toBe("2028-02-29");
    expect(nextOn({ date: "2026-12-10", recurring: false }, "2026-12-14")).toBeNull();
    expect(nextOn({ date: "2027-01-10", recurring: false }, "2026-12-14")).toBe("2027-01-10");
  });

  it("treats birthdays and anniversaries as yearly, in English, Hinglish and Hindi, and weddings as once", () => {
    for (const name of ["Daughter's birthday", "Wedding anniversary", "beti ka janamdin", "शादी की सालगिरह"]) expect(recursYearly(name)).toBe(true);
    for (const name of ["Wedding", "College fest"]) expect(recursYearly(name)).toBe(false);
  });

  it("suggests a message from 21 days before until the day before, never on the day or earlier", () => {
    const people = [lead("a")];
    const on = (date: string) => run(state({ leads: people, occasions: [occ("o", "a", date)] }), occasion);
    expect(on("2019-12-15")).toHaveLength(1);
    expect(on("2020-01-04")).toHaveLength(1); // 21 days ahead
    expect(on("2020-01-05")).toHaveLength(0); // 22 days ahead
    expect(on("2019-12-14")).toHaveLength(0); // today
    const [card] = on("2019-12-25");
    expect(card).toMatchObject({ kind: "occasion", lead_id: "a", dedupe_key: "occasion:o:2026-12-25", due_at: "2026-12-04T03:30:00.000Z" });
    expect(card.evidence.note).toBe("Daughter's birthday on 25 Dec");
  });

  it("are added by the owner and removed", async () => {
    const store = demoBusinessStore(createDemoStore(now));
    const db = store.db((await store.find())!.id);
    const [someone] = await db.list("leads");
    const added = (await addOccasion(db, someone.id, { name: "Shop anniversary", date: "2021-05-02" }))!;
    expect(added).toMatchObject({ recurring: true, source: "owner", lead_id: someone.id });
    expect(await addOccasion(db, "00000000-0000-4000-8000-000000000000", { name: "x", date: "2021-05-02" })).toBeNull();
    expect(await removeOccasion(db, added.id)).toEqual({ ok: true });
    expect(await removeOccasion(db, added.id)).toBeNull();
  });
});

describe("reorder reminders", () => {
  const buyer = [order("1", "a", 30), order("2", "a", 24)]; // usually every 6 days, last 24 days ago

  it("fire once a repeat buyer is past 1.5 times their usual gap", () => {
    const [card] = run(state({ leads: [lead("a")], orders: buyer }), reorder);
    expect(card).toMatchObject({ kind: "reorder", lead_id: "a", order_id: "2", dedupe_key: "reorder:a:2", expected_inr: expect.any(Number) });
    expect(card.evidence).toMatchObject({ note: "Last order", at: daysAgo(24), after: ", usually every 6 days" });
    expect(run(state({ leads: [lead("a")], orders: [order("1", "a", 12), order("2", "a", 6)] }), reorder)).toHaveLength(0);
    expect(run(state({ leads: [lead("a")], orders: [order("1", "a", 30)] }), reorder)).toHaveLength(0);
  });

  it("wait while the customer has an order or a quote open", () => {
    expect(run(state({ leads: [lead("a")], orders: [...buyer, order("3", "a", 1, { status: "in_production" })] }), reorder)).toHaveLength(0);
  });

  it("leave out anyone who opted out or never agreed to reminders, and so do occasion messages", () => {
    const occasions = [occ("o", "a", "2019-12-20")];
    for (const who of [lead("a", { opted_out: true }), lead("a", { marketing_ok: false })]) {
      expect(run(state({ leads: [who], orders: buyer }), reorder)).toHaveLength(0);
      expect(run(state({ leads: [who], occasions }), occasion)).toHaveLength(0);
    }
  });
});

describe("reviews and referrals", () => {
  let db: Db, business: Business;
  beforeEach(async () => {
    const store = demoBusinessStore(createDemoStore(now));
    business = (await store.find())!;
    db = store.db(business.id);
  });

  it("don't ask for a review twice, and keep the owner's word that it was left", async () => {
    const delivered = order("d", "a", 5);
    expect(run(state({ leads: [lead("a")], orders: [delivered] }), reviewAsk)).toHaveLength(1);
    expect(run(state({ leads: [lead("a")], orders: [delivered], reviewed: new Set(["d"]) }), reviewAsk)).toHaveLength(0);

    const [done] = (await db.list("orders")).filter((o) => o.status === "delivered");
    const first = await askReview(db, done, now);
    expect((await askReview(db, done, new Date(now.getTime() + 3_600_000))).asked_at).toBe(first.asked_at);
    const marked = (await markReviewed(db, first.id, now))!;
    expect(marked.said_done_at).toBe(now.toISOString());
    expect((await markReviewed(db, first.id, new Date(now.getTime() + 1)))!.said_done_at).toBe(now.toISOString());
  });

  it("send the review link and the customer's own referral link when the review card is sent", async () => {
    await refreshActions(db, now);
    const card = (await db.list("actions")).find((a) => a.kind === "review_ask" && a.status === "open")!;
    const sent = await sendAction(db, business, card.id, "https://catalyst.example", now);
    const code = (await db.list("referral_codes", { eq: { lead_id: card.lead_id } }))[0].code;
    expect(sent!.text).toContain(business.review_url!);
    expect(sent!.text).toContain(`https://catalyst.example/f/${business.public_slug}?r=${code}`);
    expect(await db.list("review_requests", { eq: { order_id: card.order_id! } })).toHaveLength(1);
    // Asked, so the card doesn't come back.
    await refreshActions(db, new Date(now.getTime() + 3_600_000));
    expect((await db.list("actions")).filter((a) => a.kind === "review_ask" && a.order_id === card.order_id && a.status === "open")).toHaveLength(0);
  });

  it("name the occasion and its day in the message, in the customer's language", async () => {
    await refreshActions(db, now);
    const card = (await db.list("actions")).find((a) => a.kind === "occasion" && a.status === "open")!;
    const lead = (await db.get("leads", card.lead_id))!;
    const [o] = await db.list("occasions", { eq: { lead_id: lead.id } });
    const sent = (await sendAction(db, business, card.id, "https://catalyst.example", now))!;
    const language = lead.language ?? business.language;
    if (language === "english") expect(sent.text).toContain(`your ${o.name[0].toLowerCase()}${o.name.slice(1)} is coming up`);
    expect(sent.text).toMatch(/\d{1,2}/);
    expect(sent.text).not.toContain("your special day on ,");
    expect(sent.whatsapp).toBe(`https://wa.me/?text=${encodeURIComponent(sent.text)}`);
    expect((await db.get("actions", card.id))!.status).toBe("done");
  });

  it("give each customer one code that never changes, retrying when a code is taken", async () => {
    const coded = new Set((await db.list("referral_codes")).map((r) => r.lead_id));
    const a = (await db.list("leads")).find((l) => !coded.has(l.id))!;
    // Codes are unique across every shop, so the database can refuse one. The next try uses a new code.
    let refusals = 1;
    const picky = Object.assign(Object.create(db) as Db, {
      insert: (async (table, rows) => (table === "referral_codes" && refusals-- > 0 ? Promise.reject(new Error("duplicate key")) : db.insert(table, rows))) as Db["insert"],
    });
    const tries = ["TAKEN2", "ZZZ222"];
    const code = await referralCode(picky, a.id, () => tries.shift()!);
    expect(code).toBe("ZZZ222");
    expect(await referralCode(db, a.id)).toBe("ZZZ222");
  });

  it("count what a demo customer's link brought, with the rupees taken from their orders", async () => {
    const shreya = (await db.list("leads")).find((l) => l.name === "Shreya Nair")!;
    const brought = await referralStats(db, shreya.id);
    expect(brought.enquiries).toBe(3);
    const theirs = (await db.list("orders", { in: { lead_id: brought.leads.map((l) => l.id) } })).filter((o) => o.status !== "cancelled");
    expect(brought).toMatchObject({ orders: theirs.length, rupees: theirs.reduce((t, o) => t + o.total, 0) });
    // And the chain goes on: one of them sent someone too.
    expect((await Promise.all(brought.leads.map((l) => referralStats(db, l.id)))).some((s) => s.enquiries > 0)).toBe(true);
  });

  it("put the after-sale cards on the demo's Today list", async () => {
    const { top, rest } = await todayList(db, business, now);
    const kinds = new Set([...top, ...rest].map((c) => c.kind));
    for (const kind of ["review_ask", "reorder", "occasion"] as const) expect(kinds).toContain(kind);
    const agreed = new Set((await db.list("leads")).filter((l) => l.marketing_ok).map((l) => l.id));
    for (const c of [...top, ...rest].filter((c) => c.kind === "reorder" || c.kind === "occasion")) expect(agreed).toContain(c.lead.id);
  });
});
