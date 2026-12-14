import { route } from "@/lib/api";
import { getLead, leadPatchSchema, moveLead } from "@/lib/services/leads";

type Params = { id: string };

export const GET = route<Params>(({ db }, _, { id }) => getLead(db, id));
export const PATCH = route<Params>(async ({ db }, request, { id }) =>
  moveLead(db, id, leadPatchSchema.parse(await request.json()).status));
