import { route } from "@/lib/api";
import { createLead, listLeads, newLeadSchema } from "@/lib/services/leads";

export const GET = route(({ db }) => listLeads(db));
export const POST = route(async ({ db }, request) => createLead(db, newLeadSchema.parse(await request.json())));
