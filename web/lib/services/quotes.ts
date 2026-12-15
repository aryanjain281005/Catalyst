import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import type { Business, Extraction, Language, Lead, Order, OrderEvent, OrderStatus, Quote, QuoteItem } from "@/lib/data/types";
import { ORDER_STATUSES } from "@/lib/data/types";
import { Refused } from "@/lib/errors";
import { money } from "@/lib/format";
import { whatsappLink } from "@/lib/outreach";
import { addDays, indiaDay } from "@/lib/time";
import { advanceOf, quoteTotals } from "@/lib/quote-math";
import { moveLead } from "./leads";

export { advanceOf, quoteTotals };

const rupees = (max: number, what: string) => z.coerce.number<string | number>(`Enter ${what}`).int(`Use whole rupees for ${what}`).min(0, `${what[0].toUpperCase()}${what.slice(1)} can't be negative`).max(max, `That ${what} is too large`);
export const quoteSchema = z.object({
  items: z.array(z.object({
    product_id: z.uuid().nullable().default(null),
    description: z.string().trim().min(1, "Describe every line or remove it").max(200, "Keep each line under 200 characters"),
    qty: z.coerce.number<string | number>("Enter a quantity").int("Use whole numbers for quantity").min(1, "A quantity must be at least 1").max(100_000, "That quantity is too large"),
    unit_price: rupees(10_000_000, "a price"),
  })).min(1, "Add at least one line").max(30, "Add up to 30 lines"),
  discount: rupees(100_000_000, "the discount").default(0),
  advance_pct: z.coerce.number<string | number>().int().min(0, "Advance is 0 to 100%").max(100, "Advance is 0 to 100%").default(50),
  valid_days: z.coerce.number<string | number>().int().min(1, "A quote is valid for 1 to 60 days").max(60, "A quote is valid for 1 to 60 days").default(7),
  needed_by: z.union([z.literal(""), z.iso.date("Choose a date")]).nullable().default(null).transform((v) => v || null),
  notes: z.string().trim().max(1000, "Keep notes under 1,000 characters").default(""),
  created_from_extraction: z.uuid().nullable().default(null),
});
export type QuoteInput = z.output<typeof quoteSchema>;

// --- Owner -------------------------------------------------------------------

/** 22 letters, digits, - or _: 128 random bits, too many to guess. */
export const newToken = () => randomBytes(16).toString("base64url");

/** What the quote builder starts with: the latest requirement from the chat, priced from the product list. */
export async function quoteStart(db: Db, business: Business, lead: Lead) {
  const asked = (await db.list("extractions", { eq: { lead_id: lead.id, type: "requirement" }, order: { by: "said_at", ascending: false } }))
    .find((e) => e.status !== "rejected") as (Extraction & { fact: { type: "requirement" } }) | undefined;
  const fact = asked?.fact.type === "requirement" ? asked.fact : null;
  const product = business.products.find((p) => p.name === (fact?.product ?? lead.interest)) ?? null;
  // "50 prints" is one unit: 120 posters are three of them.
  const per = Number(product?.unit.match(/^(\d+)\s/)?.[1] ?? 1);
  const qty = Math.max(1, Math.ceil((fact?.quantity ?? per) / per));
  return {
    items: [{ product_id: product?.id ?? null, description: product?.name ?? (fact?.wants || lead.interest || "").slice(0, 200), qty, unit_price: product?.price ?? 0 }],
    discount: 0, advance_pct: 50, valid_days: 7, needed_by: fact?.needed_by ?? null, notes: "",
    created_from_extraction: asked?.id ?? null, from: asked ? { quote: asked.quote, said_at: asked.said_at } : null,
  };
}

/** Saves a draft. Product lines must name the business's own products. */
export async function createQuote(db: Db, business: Business, leadId: string, input: QuoteInput, now = new Date()) {
  const lead = await db.get("leads", leadId);
  if (!lead) return null;
  for (const item of input.items) {
    if (item.product_id && !business.products.some((p) => p.id === item.product_id)) throw new Refused("A line points at a product that isn't on your list any more.");
  }
  const { items, subtotal, discount, total, advance_pct } = quoteTotals(input.items, input.discount, input.advance_pct);
  const [quote] = await db.insert("quotes", [{
    lead_id: lead.id, token: newToken(), status: "draft", subtotal, discount, total, advance_pct,
    valid_until: addDays(indiaDay(now), input.valid_days), needed_by: input.needed_by, notes: input.notes, created_from_extraction: input.created_from_extraction,
  }]);
  await db.insert("quote_items", items.map((item, position) => ({ quote_id: quote.id, position, ...item })));
  return quote;
}

const TEXT: Record<Language, (a: { name: string; shop: string; total: string; advance: string; url: string }) => string> = {
  english: (a) => `Hi ${a.name}, here is your quote from ${a.shop}: ${a.total} in all, with ${a.advance} in advance to start. Details and payment: ${a.url}`,
  hinglish: (a) => `Hi ${a.name}, ${a.shop} ka quote: total ${a.total}, shuru karne ke liye ${a.advance} advance. Details aur payment: ${a.url}`,
  hindi: (a) => `नमस्ते ${a.name} जी, ${a.shop} का कोटेशन: कुल ${a.total}, शुरू करने के लिए ${a.advance} एडवांस। पूरा विवरण और भुगतान: ${a.url}`,
};

/** Marks a draft sent and gives back the WhatsApp message with its link. Sending is the owner's tap. */
export async function sendQuote(db: Db, business: Business, id: string, origin: string, now = new Date()) {
  const quote = await db.get("quotes", id);
  if (!quote) return null;
  const lead = await db.get("leads", quote.lead_id);
  if (!lead) return null;
  if (quote.status === "draft") {
    const sent = await db.claim("quotes", id, { status: "draft" }, { status: "sent", sent_at: now.toISOString() });
    if (sent) {
      await db.insert("lead_activities", [{ lead_id: lead.id, type: "message_sent", channel: "whatsapp", body: "Sent a quote", detail: { quote_id: id }, occurred_at: now.toISOString() }]);
      // A quote replaces the estimate: from now on the lead is worth what it says. A customer who
      // already bought keeps the value of that sale; the repeat order counts on its own.
      await db.update("leads", lead.id, { last_contacted_at: now.toISOString(), ...(lead.status !== "won" && { est_value: quote.total }) });
      if (["new", "contacted", "qualified"].includes(lead.status)) await moveLead(db, lead.id, "proposal", now);
    }
  } else if (!["sent", "viewed"].includes(quote.status)) throw new Refused(`This quote was ${quote.status}. Make a new one to send.`);
  const url = `${origin.replace(/\/$/, "")}/q/${quote.token}`;
  const text = TEXT[lead.language ?? business.language]({ name: lead.name.split(" ")[0], shop: business.name, total: money(quote.total), advance: money(advanceOf(quote.total, quote.advance_pct)), url });
  // Sample leads have invented numbers, so WhatsApp asks who to send to instead.
  return { url, text, whatsapp: whatsappLink(lead.is_demo ? null : lead.phone ?? "", text) };
}

/**
 * The customer said yes: the quote is accepted, an order is made and the lead is won. Does what
 * decide_quote in supabase/schemas/02_functions.sql does, for the demo and for the owner's own button.
 */
export async function acceptQuote(db: Db, quote: Quote, by: "owner" | "customer", now = new Date()) {
  const today = indiaDay(now);
  if (quote.valid_until < today && ["sent", "viewed"].includes(quote.status)) {
    await db.claim("quotes", quote.id, { status: quote.status }, { status: "expired" });
    throw new Refused("This quote has expired. Make a new one.");
  }
  if (!["sent", "viewed"].includes(quote.status) && !(by === "owner" && quote.status === "draft")) throw new Refused(`This quote was already ${quote.status}.`);
  const claimed = await db.claim("quotes", quote.id, { status: quote.status }, { status: "accepted", decided_at: now.toISOString() });
  if (!claimed) throw new Refused("This quote just changed. Reload the page.");
  try {
    await db.insert("lead_activities", [{ lead_id: quote.lead_id, type: "note", channel: by === "customer" ? "website" : null, body: by === "customer" ? "Accepted the quote" : "Quote accepted", occurred_at: now.toISOString() }]);
    const lead = await db.get("leads", quote.lead_id);
    if (lead && lead.status !== "won") await db.update("leads", quote.lead_id, { est_value: quote.total });
    const [order] = await db.insert("orders", [{ lead_id: quote.lead_id, quote_id: quote.id, total: quote.total, due_on: quote.needed_by, updated_at: now.toISOString() }]);
    await db.insert("order_events", [{ order_id: order.id, kind: "created", note: by === "customer" ? "Accepted on the quote page" : "Accepted by the owner", at: now.toISOString() }]);
    await moveLead(db, quote.lead_id, "won", now);
    return order;
  } catch (error) {
    await db.update("quotes", quote.id, { status: quote.status, decided_at: null });
    throw error;
  }
}

export async function declineQuote(db: Db, quote: Quote, by: "owner" | "customer", now = new Date()) {
  if (!["sent", "viewed"].includes(quote.status)) throw new Refused(`This quote was already ${quote.status}.`);
  const claimed = await db.claim("quotes", quote.id, { status: quote.status }, { status: "declined", decided_at: now.toISOString() });
  if (!claimed) throw new Refused("This quote just changed. Reload the page.");
  await db.insert("lead_activities", [{ lead_id: quote.lead_id, type: "note", channel: by === "customer" ? "website" : null, body: by === "customer" ? "Declined the quote" : "Quote declined", occurred_at: now.toISOString() }]);
  return claimed;
}

/** Quotes nobody answered in time. Run on every read, so the owner never sees one as still open. */
export async function expireQuotes(db: Db, now = new Date()) {
  const today = indiaDay(now);
  const open = await db.list("quotes", { in: { status: ["sent", "viewed"] } });
  const late = open.filter((q) => q.valid_until < today);
  await Promise.all(late.map((q) => db.claim("quotes", q.id, { status: q.status }, { status: "expired" })));
  return late.length;
}

export type QuoteView = Quote & { items: QuoteItem[]; advance: number; order: Order | null };

export async function leadQuotes(db: Db, leadId: string, now = new Date()): Promise<QuoteView[]> {
  await expireQuotes(db, now);
  const quotes = await db.list("quotes", { eq: { lead_id: leadId }, order: { by: "created_at", ascending: false } });
  if (quotes.length === 0) return [];
  const [items, orders] = await Promise.all([db.list("quote_items", { in: { quote_id: quotes.map((q) => q.id) } }), db.list("orders", { eq: { lead_id: leadId } })]);
  return quotes.map((q) => ({
    ...q, advance: advanceOf(q.total, q.advance_pct), order: orders.find((o) => o.quote_id === q.id) ?? null,
    items: items.filter((i) => i.quote_id === q.id).sort((a, b) => a.position - b.position),
  }));
}

/** The newest quote of each lead, for lists. */
export async function quoteStatuses(db: Db, now = new Date()) {
  await expireQuotes(db, now);
  const quotes = await db.list("quotes", { order: { by: "created_at" } });
  return new Map(quotes.map((q) => [q.lead_id, { status: q.status, total: q.total }]));
}

// --- Orders --------------------------------------------------------------------

export const paymentSchema = z.object({
  amount: z.coerce.number<string | number>("Enter the amount").int("Use whole rupees").min(1, "Enter the amount"),
  note: z.string().trim().max(200).default(""),
});

/** Adds a payment. A repeated payment id from Razorpay changes nothing. */
export async function recordPayment(db: Db, orderId: string, { amount, note }: z.output<typeof paymentSchema>, { external_id = null as string | null, now = new Date() } = {}) {
  const order = await db.get("orders", orderId);
  if (!order) return null;
  if (external_id && (await db.list("order_events", { eq: { external_id } })).length) return order;
  if (order.status === "cancelled") throw new Refused("This order was cancelled.");
  if (order.paid + amount > order.total) throw new Refused(`That is more than the ${money(order.total - order.paid)} still to pay.`);
  const at = now.toISOString();
  const next = await db.claim("orders", order.id, { paid: order.paid }, {
    paid: order.paid + amount, updated_at: at, ...(order.status === "confirmed" && { status: "advance_paid" as const }),
  });
  if (!next) throw new Refused("This order just changed. Reload the page.");
  await db.insert("order_events", [
    { order_id: order.id, kind: "payment", amount, note: note || (order.paid === 0 ? "Advance received" : "Payment received"), external_id, at },
    ...(next.status !== order.status ? [{ order_id: order.id, kind: "status" as const, note: next.status, at }] : []),
  ]);
  return next;
}

export const orderStatusSchema = z.object({ status: z.enum(ORDER_STATUSES) });

export async function moveOrder(db: Db, orderId: string, status: OrderStatus, now = new Date()) {
  const order = await db.get("orders", orderId);
  if (!order) return null;
  if (order.status === status) return order;
  if (order.status === "cancelled" || order.status === "delivered") throw new Refused(`This order is ${order.status} already.`);
  const at = now.toISOString();
  const next = await db.claim("orders", orderId, { status: order.status }, { status, updated_at: at, ...(status === "delivered" && { delivered_on: indiaDay(now) }) });
  if (!next) throw new Refused("This order just changed. Reload the page.");
  await db.insert("order_events", [{ order_id: orderId, kind: "status", note: status, at }]);
  return next;
}

export type OrderCard = Order & { lead: Pick<Lead, "id" | "name" | "phone">; advance: number; late: boolean; due_soon: boolean; events: OrderEvent[] };

/** Every order by stage, with what is late or due within two days. */
export async function ordersBoard(db: Db, now = new Date()) {
  const [orders, leads, events, quotes] = await Promise.all([db.list("orders", { order: { by: "created_at", ascending: false } }), db.list("leads"), db.list("order_events", { order: { by: "at" } }), db.list("quotes", { eq: { status: "accepted" } })]);
  const today = indiaDay(now);
  const open = (o: Order) => o.status !== "delivered" && o.status !== "cancelled";
  const cards: OrderCard[] = orders.flatMap((o) => {
    const lead = leads.find((l) => l.id === o.lead_id);
    const quote = quotes.find((q) => q.id === o.quote_id);
    return lead ? [{ ...o, lead: { id: lead.id, name: lead.name, phone: lead.phone }, advance: quote ? advanceOf(quote.total, quote.advance_pct) : 0, late: open(o) && !!o.due_on && o.due_on < today, due_soon: open(o) && !!o.due_on && o.due_on >= today && o.due_on <= addDays(today, 2), events: events.filter((e) => e.order_id === o.id) }] : [];
  });
  const columns = ORDER_STATUSES.map((status) => ({ status, orders: cards.filter((c) => c.status === status) }));
  return { columns, toCollect: cards.filter((c) => c.status !== "cancelled").reduce((t, c) => t + c.total - c.paid, 0) };
}
