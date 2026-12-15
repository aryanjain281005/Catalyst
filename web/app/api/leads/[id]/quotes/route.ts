import { route } from "@/lib/api";
import { createQuote, quoteSchema } from "@/lib/services/quotes";

/** Saves a draft quote for the lead. Every amount is worked out on the server. */
export const POST = route<{ id: string }>(async ({ db, business }, request, { id }) => createQuote(db, business, id, quoteSchema.parse(await request.json())));
