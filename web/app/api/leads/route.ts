import { z } from "zod";
import { route } from "@/lib/api";
import { createLead, listLeads, newLeadSchema } from "@/lib/services/leads";

const extras = z.object({
  /** Add them even though someone with this contact is already there. */
  anyway: z.boolean().default(false),
  origin: z.enum(["form", "chat"]).default("form"),
  note: z.string().trim().max(2000, "Keep notes under 2,000 characters").default(""),
});

export const GET = route(({ db }) => listLeads(db));
export const POST = route(async ({ db }, request) => {
  const body = await request.json();
  return createLead(db, newLeadSchema.parse(body), extras.parse(body));
});
