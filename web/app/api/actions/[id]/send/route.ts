import { route } from "@/lib/api";
import { sendAction } from "@/lib/services/actions";
import { siteUrl } from "@/lib/site";

/** Gives back the card's message and WhatsApp link, logs it on the timeline and marks the card done. */
export const POST = route<{ id: string }>(async ({ db, business }, _request, { id }) => sendAction(db, business, id, await siteUrl()));
