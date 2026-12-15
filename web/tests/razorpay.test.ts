import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Quote } from "@/lib/data/types";
import { createAdvanceLink, handlePaid, verifySignature } from "@/lib/payments/razorpay";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let quote: Quote;
beforeEach(async () => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
  const store = demoBusinessStore(createDemoStore(now));
  db = store.db((await store.find())!.id);
  [quote] = await db.list("quotes", { eq: { status: "viewed" } });
  await db.update("quotes", quote.id, { payment_link_id: "plink_1", valid_until: "2027-01-01" });
  quote = (await db.get("quotes", quote.id))!;
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_x");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "secret");
});
afterEach(() => vi.unstubAllEnvs());

const paid = (payment = "pay_1", paise = quote.total * 50) => ({ event: "payment_link.paid", payload: { payment_link: { entity: { id: "plink_1" } }, payment: { entity: { id: payment, amount: paise, status: "captured" } } } });
const find = async (id: string) => (id === "plink_1" ? { quote: (await db.get("quotes", quote.id))!, db } : null);

it("checks the webhook signature with the secret, in constant time", () => {
  const body = JSON.stringify({ event: "payment_link.paid" });
  const good = createHmac("sha256", "whsec").update(body).digest("hex");
  expect(verifySignature(body, good, "whsec")).toBe(true);
  expect(verifySignature(`${body} `, good, "whsec")).toBe(false);
  expect(verifySignature(body, "short", "whsec")).toBe(false);
  expect(verifySignature(body, good, "")).toBe(false);
  expect(verifySignature(body, null, "whsec")).toBe(false);
});

it("asks for the advance in paise, sends no customer details, and keeps the link", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ id: "plink_9", short_url: "https://rzp.io/i/abc" }));
  expect(await createAdvanceLink(quote, "IMPOSTER", "https://x.example/q/t", fetcher)).toEqual({ id: "plink_9", url: "https://rzp.io/i/abc" });
  const [url, init] = fetcher.mock.calls[0];
  const body = JSON.parse(String(init!.body));
  expect(url).toBe("https://api.razorpay.com/v1/payment_links");
  expect(body).toMatchObject({ amount: Math.round(quote.total / 2) * 100, currency: "INR", reference_id: quote.id });
  expect(body.customer).toBeUndefined();
  expect(new Headers(init!.headers).get("authorization")).toBe(`Basic ${Buffer.from("rzp_test_x:secret").toString("base64")}`);
});

it("accepts the quote and counts a payment once, however often the webhook comes", async () => {
  expect(await handlePaid(paid(), find, now)).toBe("paid");
  expect(await handlePaid(paid(), find, now)).toBe("paid");
  const [order] = await db.list("orders", { eq: { quote_id: quote.id } });
  expect(order).toMatchObject({ paid: Math.round(quote.total / 2), status: "advance_paid" });
  expect((await db.get("quotes", quote.id))!.status).toBe("accepted");
  expect((await db.list("order_events", { eq: { order_id: order.id, kind: "payment" } }))).toHaveLength(1);
});

it("ignores other events and links it doesn't know", async () => {
  expect(await handlePaid({ event: "payment.failed" }, find, now)).toBe("ignored");
  expect(await handlePaid({ ...paid(), payload: { ...paid().payload, payment_link: { entity: { id: "plink_x" } } } }, find, now)).toBe("unknown");
  expect(await db.list("orders", { eq: { quote_id: quote.id } })).toEqual([]);
});
