import "server-only";
import { createClient } from "@supabase/supabase-js";
import { demoBusinessStore, demoStore } from "@/lib/data/demo";
import { isDemoMode, supabaseEnv } from "@/lib/env";
import { Refused } from "@/lib/errors";
import { publicView, type PublicQuote } from "@/lib/quote-view";
import { acceptQuote, declineQuote } from "@/lib/services/quotes";
import { indiaDay } from "@/lib/time";

const TOKEN = /^[A-Za-z0-9_-]{22}$/;

/** A visitor with a quote link. On a live site this is the anonymous key, which can only call the two quote functions. */
const visitor = () => {
  const { url, key } = supabaseEnv();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
};

async function demoQuote(token: string) {
  const store = demoStore();
  const quote = store.data.quotes.find((q) => q.token === token && q.status !== "draft");
  return quote ? { quote, store, db: demoBusinessStore(store).db(store.business.id) } : null;
}

/** Opens a quote by its link: marks it seen, or expired when it is too late. Null when there is none. */
export async function viewQuote(token: string, now = new Date()): Promise<PublicQuote | null> {
  if (!TOKEN.test(token)) return null;
  if (!isDemoMode()) {
    const { data, error } = await visitor().rpc("quote_by_token", { token });
    if (error) throw new Error(`Could not load the quote: ${error.message}`);
    return (data as PublicQuote | null) ?? null;
  }
  const found = await demoQuote(token);
  if (!found) return null;
  const { quote, store, db } = found;
  if (["sent", "viewed"].includes(quote.status) && quote.valid_until < indiaDay(now)) await db.update("quotes", quote.id, { status: "expired" });
  else if (quote.status === "sent") await db.update("quotes", quote.id, { status: "viewed", viewed_at: now.toISOString() });
  const q = (await db.get("quotes", quote.id))!;
  const lead = (await db.get("leads", q.lead_id))!;
  const items = await db.list("quote_items", { eq: { quote_id: q.id } });
  const [order] = await db.list("orders", { eq: { quote_id: q.id } });
  return publicView(q, items, store.business, lead, order ?? null);
}

/** The customer's answer. Gives back the quote's status afterwards, or null when there is no such quote. */
export async function decideByToken(token: string, accept: boolean, now = new Date()): Promise<string | null> {
  if (!TOKEN.test(token)) return null;
  if (!isDemoMode()) {
    const { data, error } = await visitor().rpc("decide_quote", { token, accept });
    if (error) throw new Error(`Could not save your answer: ${error.message}`);
    return data as string | null;
  }
  const found = await demoQuote(token);
  if (!found) return null;
  const { quote, db } = found;
  try {
    if (accept) await acceptQuote(db, quote, "customer", now);
    else await declineQuote(db, quote, "customer", now);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
  }
  return (await db.get("quotes", quote.id))!.status;
}
