import { NextResponse } from "next/server";
import { demoBusinessStore, demoStore } from "@/lib/data/demo";
import { quoteByPaymentLink } from "@/lib/data/supabase";
import { isDemoMode } from "@/lib/env";
import { handlePaid, verifySignature } from "@/lib/payments/razorpay";
import { serviceClient } from "@/lib/supabase/service";

/** Razorpay tells us a payment link was paid. Off until RAZORPAY_WEBHOOK_SECRET is set. */
export async function POST(request: Request) {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) return NextResponse.json({ error: "Payments are not set up." }, { status: 404 });
  const body = await request.text();
  if (!verifySignature(body, request.headers.get("x-razorpay-signature"))) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  const find = async (linkId: string) => {
    if (!isDemoMode()) return quoteByPaymentLink(serviceClient(), linkId);
    const store = demoStore();
    const quote = store.data.quotes.find((q) => q.payment_link_id === linkId);
    return quote ? { quote, db: demoBusinessStore(store).db(store.business.id) } : null;
  };
  try {
    return NextResponse.json({ result: await handlePaid(JSON.parse(body), find) });
  } catch (error) {
    console.error(error);
    // Razorpay tries again later, and a payment it already sent is never counted twice.
    return NextResponse.json({ error: "Could not record the payment" }, { status: 500 });
  }
}
