import { z } from "zod";
import { route } from "@/lib/api";
import { Refused } from "@/lib/errors";
import { acceptQuote, declineQuote } from "@/lib/services/quotes";

const schema = z.object({ action: z.enum(["accept", "decline"]) });

/** The customer answered somewhere else, such as in the chat. */
export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) => {
  const { action } = schema.parse(await request.json());
  const quote = await db.get("quotes", id);
  if (!quote) return null;
  return action === "accept" ? acceptQuote(db, quote, "owner") : declineQuote(db, quote, "owner");
});

/** Only a draft can be thrown away. A sent quote is part of the record. */
export const DELETE = route<{ id: string }>(async ({ db }, _request, { id }) => {
  const quote = await db.get("quotes", id);
  if (!quote) return null;
  if (quote.status !== "draft") throw new Refused("Only a draft can be deleted.");
  await db.remove("quotes", id);
  return { ok: true };
});
