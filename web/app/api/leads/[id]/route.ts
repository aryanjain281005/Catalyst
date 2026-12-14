import { route } from "@/lib/api";
import { deleteLead, editLead, getLead, leadEditSchema } from "@/lib/services/leads";

type Params = { id: string };

export const GET = route<Params>(({ db }, _, { id }) => getLead(db, id));
export const PATCH = route<Params>(async ({ db }, request, { id }) => editLead(db, id, leadEditSchema.parse(await request.json())));
export const DELETE = route<Params>(({ db }, _, { id }) => deleteLead(db, id));
