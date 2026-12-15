import { route } from "@/lib/api";
import { Refused } from "@/lib/errors";
import { createAdvanceLink, razorpayReady } from "@/lib/payments/razorpay";
import { siteUrl } from "@/lib/site";

/** Makes a Razorpay page for the advance and puts it on the quote. Only when the keys are set. */
export const POST = route<{ id: string }>(async ({ db, business }, _request, { id }) => {
  if (!razorpayReady()) throw new Refused("Card payments need Razorpay keys. Customers can still pay by UPI.");
  const quote = await db.get("quotes", id);
  if (!quote) return null;
  if (!["sent", "viewed"].includes(quote.status)) throw new Refused("Send the quote first.");
  if (quote.payment_link_url) return { url: quote.payment_link_url };
  const link = await createAdvanceLink(quote, business.name, `${await siteUrl()}/q/${quote.token}`);
  if (!link) throw new Refused("This quote asks for no advance.");
  await db.update("quotes", id, { payment_link_id: link.id, payment_link_url: link.url });
  return { url: link.url };
});
