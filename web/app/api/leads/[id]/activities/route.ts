import { route } from "@/lib/api";
import { addNote, getLead, noteSchema } from "@/lib/services/leads";

type Params = { id: string };

export const GET = route<Params>(async ({ db }, _, { id }) => (await getLead(db, id))?.activities ?? null);
export const POST = route<Params>(async ({ db }, request, { id }) =>
  addNote(db, id, noteSchema.parse(await request.json()).body));
