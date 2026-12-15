import type { Business, Language, Lead, Order, OrderStatus, Quote, QuoteItem, QuoteStatus } from "@/lib/data/types";

export const QUOTE_LABEL: Record<QuoteStatus, string> = { draft: "Draft", sent: "Sent", viewed: "Opened", accepted: "Accepted", declined: "Declined", expired: "Expired" };
export const ORDER_LABEL: Record<OrderStatus, string> = { confirmed: "Confirmed", advance_paid: "Advance paid", in_production: "Printing", ready: "Ready", delivered: "Delivered", cancelled: "Cancelled" };

/** Everything the public quote page may show. Nothing else about the shop or the customer leaves the server. */
export type PublicQuote = {
  status: Exclude<QuoteStatus, "draft">;
  shop: string; upi_id: string | null;
  /** First name only. */
  customer: string; language: Language;
  items: { description: string; qty: number; unit_price: number; line_total: number }[];
  subtotal: number; discount: number; total: number; advance_pct: number; advance: number;
  valid_until: string; needed_by: string | null; notes: string; short_id: string; paid: number; payment_link_url: string | null;
};

/** The same fields, in the same shape, as quote_by_token in supabase/schemas/02_functions.sql. */
export function publicView(q: Quote, items: QuoteItem[], business: Pick<Business, "name" | "upi_id" | "language">, lead: Pick<Lead, "name" | "language">, order: Pick<Order, "paid"> | null): PublicQuote {
  return {
    status: q.status as PublicQuote["status"], shop: business.name, upi_id: business.upi_id,
    customer: lead.name.split(" ")[0], language: lead.language ?? business.language,
    items: items.toSorted((a, b) => a.position - b.position).map(({ description, qty, unit_price, line_total }) => ({ description, qty, unit_price, line_total })),
    subtotal: q.subtotal, discount: q.discount, total: q.total, advance_pct: q.advance_pct, advance: Math.round((q.total * q.advance_pct) / 100),
    valid_until: q.valid_until, needed_by: q.needed_by, notes: q.notes, short_id: q.id.slice(0, 8).toUpperCase(), paid: order?.paid ?? 0, payment_link_url: q.payment_link_url,
  };
}
