import { z } from "zod";
import { route } from "@/lib/api";
import { pasteSchema, savePasted } from "@/lib/services/conversations";
import { createLead, listLeads, newLeadSchema } from "@/lib/services/leads";

const extras = z.object({
  /** Add them even though someone with this contact is already there. */
  anyway: z.boolean().default(false),
  origin: z.enum(["form", "chat"]).default("form"),
  note: z.string().trim().max(2000, "Keep notes under 2,000 characters").default(""),
  /** The pasted chat this lead came from, saved as their conversation. */
  chat: pasteSchema.optional(),
});

export const GET = route(({ db }) => listLeads(db));
export const POST = route(async ({ db, business }, request) => {
  const body = await request.json();
  const { chat, ...options } = extras.parse(body);
  const result = await createLead(db, newLeadSchema.parse(body), options);
  if (!chat) return result;
  try {
    await savePasted(db, business, result.lead.id, { ...chat, customer: chat.customer || result.lead.name });
    return result;
  } catch (error) {
    // The lead is in the list by now. Losing the copy of the chat must not look like losing the lead.
    console.error("Saving the pasted chat failed", error);
    return { ...result, chat_lost: true };
  }
});
