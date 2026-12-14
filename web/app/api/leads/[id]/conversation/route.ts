import { route } from "@/lib/api";
import { leadChats, pasteSchema, savePasted } from "@/lib/services/conversations";

export const GET = route<{ id: string }>(({ db }, _request, { id }) => leadChats(db, id));
export const POST = route<{ id: string }>(async ({ db, business }, request, { id }) => savePasted(db, business, id, pasteSchema.parse(await request.json())));
