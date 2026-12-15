import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Lead } from "@/lib/data/types";
import { publicView } from "@/lib/quote-view";
import { upiLink } from "@/lib/upi";
import { acceptQuote, advanceOf, createQuote, declineQuote, expireQuotes, leadQuotes, moveOrder, ordersBoard, quoteSchema, quoteStart, quoteTotals, recordPayment, sendQuote } from "@/lib/services/quotes";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
let lead: Lead;
beforeEach(async () => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  lead = (await db.list("leads", { eq: { status: "qualified" } })).find((l) => l.phone)!;
});
const a3 = () => business.products.find((p) => p.name === "Custom A3 poster")!;
const draft = (over: object = {}) => createQuote(db, business, lead.id, quoteSchema.parse({ items: [{ product_id: a3().id, description: "Custom A3 poster", qty: 5, unit_price: 299 }], discount: 95, ...over }), now);

describe("sums", () => {
  it("adds lines, takes off the discount and rounds the advance like the database", () => {
    expect(quoteTotals([{ qty: 5, unit_price: 299 }, { qty: 1, unit_price: 150 }], 145, 50)).toMatchObject({ subtotal: 1645, total: 1500, advance: 750 });
    expect([advanceOf(999, 50), advanceOf(1001, 33), advanceOf(0, 50), advanceOf(1400, 0)]).toEqual([500, 330, 0, 0]);
    expect(() => quoteTotals([{ qty: 1, unit_price: 299 }], 300)).toThrow(/discount/);
  });
  it("refuses fractions, negatives and empty quotes before they reach the database", () => {
    const parse = (items: object[], extra = {}) => quoteSchema.safeParse({ items, ...extra }).error?.issues[0].message;
    expect(parse([{ description: "A3", qty: 1.5, unit_price: 299 }])).toMatch(/whole numbers/);
    expect(parse([{ description: "A3", qty: 1, unit_price: -1 }])).toMatch(/negative/);
    expect(parse([{ description: "A3", qty: 1, unit_price: 299.5 }])).toMatch(/whole rupees/);
    expect(parse([])).toMatch(/at least one/);
    expect(parse([{ description: "A3", qty: 1, unit_price: 299 }], { advance_pct: 120 })).toMatch(/0 to 100/);
  });
  it("builds the UPI link with the amount, and none without an ID", () => {
    expect(upiLink({ vpa: "shop@okbank", name: "IMPOSTER", amount: 700, note: "Quote 1A2B" })).toBe("upi://pay?pa=shop%40okbank&pn=IMPOSTER&am=700.00&cu=INR&tn=Quote%201A2B");
    expect(upiLink({ vpa: "not an id", name: "x", amount: 700, note: "" })).toBeNull();
    expect(upiLink({ vpa: "shop@okbank", name: "x", amount: 0, note: "" })).toBeNull();
  });
});

describe("a quote", () => {
  it("starts from the latest requirement in the chat, priced from the product list", async () => {
    const [talk] = await db.list("conversations", { eq: { lead_id: lead.id } });
    await db.insert("extractions", [{ conversation_id: talk.id, lead_id: lead.id, type: "requirement", quote: "120 event posters by the 20th", said_at: now.toISOString(),
      fact: { type: "requirement", wants: "event posters", product: "Bulk event posters", quantity: 120, size: null, needed_words: "by the 20th", needed_by: "2026-12-20" } }]);
    const start = await quoteStart(db, business, lead);
    expect(start.items).toEqual([{ product_id: business.products.find((p) => p.name === "Bulk event posters")!.id, description: "Bulk event posters", qty: 3, unit_price: 4999 }]);
    expect([start.needed_by, start.from?.quote]).toEqual(["2026-12-20", "120 event posters by the 20th"]);
  });

  it("is a draft until sent, then the lead gets a message in their language with the link", async () => {
    const quote = (await draft())!;
    expect(quote).toMatchObject({ status: "draft", subtotal: 1495, discount: 95, total: 1400, valid_until: "2026-12-21" });
    expect(quote.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await db.update("leads", lead.id, { language: "hinglish" });
    const sent = (await sendQuote(db, business, quote.id, "https://catalyst.example", now))!;
    expect(sent.text).toBe(`Hi ${lead.name.split(" ")[0]}, IMPOSTER ka quote: total ₹1,400, shuru karne ke liye ₹700 advance. Details aur payment: https://catalyst.example/q/${quote.token}`);
    // A sample lead's number is invented, so it never goes into the link.
    expect(sent.whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/);
    await db.update("leads", lead.id, { is_demo: false });
    expect((await sendQuote(db, business, quote.id, "https://catalyst.example", now))!.whatsapp).toMatch(/^https:\/\/wa\.me\/91\d{10}\?text=/);
    await db.update("leads", lead.id, { is_demo: true });
    expect((await db.get("leads", lead.id))!).toMatchObject({ status: "proposal", est_value: 1400 });
    expect(await db.list("lead_activities", { eq: { lead_id: lead.id, body: "Sent a quote" } })).toHaveLength(1);
    // Sending again only gives the message back.
    await sendQuote(db, business, quote.id, "https://catalyst.example", now);
    expect(await db.list("lead_activities", { eq: { lead_id: lead.id, body: "Sent a quote" } })).toHaveLength(1);
  });

  it("refuses a product line that isn't the business's", async () => {
    await expect(draft({ items: [{ product_id: crypto.randomUUID(), description: "Mug", qty: 1, unit_price: 99 }], discount: 0 })).rejects.toThrow(/isn't on your list/);
  });

  it("accepted once makes one order and wins the lead, as the database does", async () => {
    const quote = (await draft())!;
    await sendQuote(db, business, quote.id, "https://x.example", now);
    const order = await acceptQuote(db, (await db.get("quotes", quote.id))!, "customer", now);
    expect(order).toMatchObject({ status: "confirmed", total: 1400, paid: 0 });
    await expect(acceptQuote(db, (await db.get("quotes", quote.id))!, "customer", now)).rejects.toThrow(/already accepted/);
    expect(await db.list("orders", { eq: { quote_id: quote.id } })).toHaveLength(1);
    expect((await db.get("leads", lead.id))!.status).toBe("won");
    expect((await db.list("lead_activities", { eq: { lead_id: lead.id } })).filter((a) => a.occurred_at === now.toISOString()).map((a) => a.body)).toEqual(["Sent a quote", "Moved from qualified to proposal", "Accepted the quote", "Moved from proposal to won"]);
  });

  it("lets a customer who already bought order again, keeping the value of their first sale, as the database does", async () => {
    await db.update("leads", lead.id, { status: "won", est_value: 999 });
    const quote = (await draft())!;
    await sendQuote(db, business, quote.id, "https://x.example", now);
    expect((await db.get("leads", lead.id))!.est_value).toBe(999);
    const order = await acceptQuote(db, (await db.get("quotes", quote.id))!, "owner", now);
    expect(order.total).toBe(1400);
    expect((await db.get("leads", lead.id))!).toMatchObject({ status: "won", est_value: 999 });
  });

  it("can be declined, and expires when nobody answers in time", async () => {
    const one = (await draft())!;
    await sendQuote(db, business, one.id, "https://x.example", now);
    await declineQuote(db, (await db.get("quotes", one.id))!, "owner", now);
    expect((await db.get("quotes", one.id))!.status).toBe("declined");
    const two = (await draft({ valid_days: 1 }))!;
    await sendQuote(db, business, two.id, "https://x.example", now);
    const later = new Date(now.getTime() + 3 * 86_400_000);
    expect((await leadQuotes(db, lead.id, later)).find((q) => q.id === two.id)?.status).toBe("expired");
    await expect(acceptQuote(db, (await db.get("quotes", two.id))!, "customer", later)).rejects.toThrow(/expired/);
    expect(await expireQuotes(db, later)).toBe(0);
  });
});

describe("an order", () => {
  const ordered = async () => {
    const quote = (await draft())!;
    await sendQuote(db, business, quote.id, "https://x.example", now);
    return acceptQuote(db, (await db.get("quotes", quote.id))!, "owner", now);
  };
  it("takes the advance, refuses more than is owed, and counts a Razorpay payment once", async () => {
    const order = await ordered();
    expect(await recordPayment(db, order.id, { amount: 700, note: "" }, { now })).toMatchObject({ paid: 700, status: "advance_paid" });
    await expect(recordPayment(db, order.id, { amount: 800, note: "" }, { now })).rejects.toThrow(/₹700 still to pay/);
    await recordPayment(db, order.id, { amount: 700, note: "Razorpay" }, { external_id: "pay_1", now });
    expect(await recordPayment(db, order.id, { amount: 700, note: "Razorpay" }, { external_id: "pay_1", now })).toMatchObject({ paid: 1400 });
    expect((await db.list("order_events", { eq: { order_id: order.id } })).map((e) => [e.kind, e.amount, e.note])).toEqual([
      ["created", null, "Accepted by the owner"], ["payment", 700, "Advance received"], ["status", null, "advance_paid"], ["payment", 700, "Razorpay"],
    ]);
  });
  it("moves through stages, and a delivered or cancelled one stays put", async () => {
    const order = await ordered();
    expect(await moveOrder(db, order.id, "delivered", now)).toMatchObject({ status: "delivered", delivered_on: "2026-12-14" });
    await expect(moveOrder(db, order.id, "in_production", now)).rejects.toThrow(/delivered already/);
  });
});

describe("the demo", () => {
  it("has quotes and orders from its chats, with totals the chats name", async () => {
    const [quotes, orders, leads, items] = await Promise.all([db.list("quotes"), db.list("orders"), db.list("leads"), db.list("quote_items")]);
    expect(quotes.length).toBeGreaterThanOrEqual(20);
    expect(orders.length).toBeGreaterThanOrEqual(12);
    for (const q of quotes) {
      const lines = items.filter((i) => i.quote_id === q.id);
      expect(q.subtotal, q.id).toBe(lines.reduce((t, i) => t + i.qty * i.unit_price, 0));
      expect(q.total).toBe(leads.find((l) => l.id === q.lead_id)!.est_value);
    }
    // Orders from quotes are what the won leads were worth, so earlier numbers still hold.
    // Repeat orders, with no quote, come only from customers who already bought.
    const won = leads.filter((l) => l.status === "won");
    expect(orders.filter((o) => o.quote_id).reduce((t, o) => t + o.total, 0)).toBe(won.reduce((t, l) => t + l.est_value, 0));
    const repeats = orders.filter((o) => !o.quote_id);
    expect(repeats.length).toBeGreaterThan(0);
    for (const o of repeats) expect(won.map((l) => l.id)).toContain(o.lead_id);
    expect(new Set(orders.map((o) => o.status)).size).toBeGreaterThan(1);
    const board = await ordersBoard(db, now);
    expect(board.columns.flatMap((c) => c.orders)).toHaveLength(orders.length);
    expect(board.toCollect).toBe(orders.reduce((t, o) => t + o.total - o.paid, 0));
  });
  it("names in the chat every advance it says came with a screenshot", async () => {
    const shown = new Set((await db.list("order_events")).filter((e) => e.note.includes("screenshot in the chat")).map((e) => e.order_id));
    const orders = (await db.list("orders")).filter((o) => shown.has(o.id) && o.paid < o.total);
    expect(orders.length).toBeGreaterThan(0);
    for (const order of orders) {
      const [talk] = await db.list("conversations", { eq: { lead_id: order.lead_id } });
      const said = (await db.list("messages", { eq: { conversation_id: talk.id, direction: "in" } })).map((m) => m.body.replaceAll(",", "")).join(" ");
      expect(said).toContain(String(order.paid));
    }
  });
  it("shows a customer its quote without contact details", async () => {
    const [quote] = await db.list("quotes", { eq: { status: "viewed" } });
    const view = publicView(quote, await db.list("quote_items", { eq: { quote_id: quote.id } }), business, (await db.get("leads", quote.lead_id))!, null);
    expect(JSON.stringify(view)).not.toMatch(/@example\.com|\+91|token/);
  });
});
