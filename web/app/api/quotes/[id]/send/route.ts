import { route } from "@/lib/api";
import { siteUrl } from "@/lib/site";
import { sendQuote } from "@/lib/services/quotes";

/** Marks the quote sent and gives back the WhatsApp message with its link. */
export const POST = route<{ id: string }>(async ({ db, business }, _request, { id }) => sendQuote(db, business, id, await siteUrl()));
