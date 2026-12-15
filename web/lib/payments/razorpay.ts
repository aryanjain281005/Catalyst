import { createHmac, timingSafeEqual } from "node:crypto";
import type { Db } from "@/lib/data/provider";
import type { Quote } from "@/lib/data/types";
import { acceptQuote, advanceOf, recordPayment } from "@/lib/services/quotes";

/** Payment links need both keys. Use test-mode keys until the owner decides otherwise. */
export const razorpayReady = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

/** A Razorpay page for the advance. The customer's name and contact details are not sent. */
export async function createAdvanceLink(quote: Quote, shop: string, quoteUrl: string, fetcher: typeof fetch = fetch) {
  const amount = advanceOf(quote.total, quote.advance_pct);
  if (amount <= 0) return null;
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const response = await fetcher("https://api.razorpay.com/v1/payment_links", {
    method: "POST",
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
    body: JSON.stringify({
      amount: amount * 100, currency: "INR", accept_partial: false, reference_id: quote.id,
      description: `Advance for ${shop} quote ${quote.id.slice(0, 8).toUpperCase()}`, notes: { quote_id: quote.id },
      callback_url: quoteUrl, callback_method: "get",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Razorpay refused the payment link (${response.status})`);
  const link = (await response.json()) as { id: string; short_url: string };
  return { id: link.id, url: link.short_url };
}

/** Razorpay signs each webhook with the secret set in its dashboard. */
export function verifySignature(body: string, signature: string | null, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  if (!secret || !signature) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(body).digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

type Paid = { event: string; payload?: { payment_link?: { entity?: { id?: string } }; payment?: { entity?: { id?: string; amount?: number; status?: string } } } };

/**
 * A paid link: the quote counts as accepted, and the payment is added to its order once, by its
 * Razorpay id, however often the webhook comes. Anything else is ignored.
 */
export async function handlePaid(event: Paid, find: (linkId: string) => Promise<{ quote: Quote; db: Db } | null>, now = new Date()) {
  const link = event.payload?.payment_link?.entity?.id;
  const payment = event.payload?.payment?.entity;
  if (event.event !== "payment_link.paid" || !link || !payment?.id || !payment.amount) return "ignored";
  const found = await find(link);
  if (!found) return "unknown";
  const { quote, db } = found;
  if (quote.status === "sent" || quote.status === "viewed") await acceptQuote(db, quote, "customer", now);
  const [order] = await db.list("orders", { eq: { quote_id: quote.id } });
  if (!order) return "no order";
  await recordPayment(db, order.id, { amount: Math.round(payment.amount / 100), note: "Paid through Razorpay" }, { external_id: payment.id, now });
  return "paid";
}
